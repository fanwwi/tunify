import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { VideoContentType } from '@prisma/client';
import { CacheService } from '../../cache/cache.service';
import { CACHE_PREFIX, CACHE_TTL, CacheNamespace } from '../../cache/cache.constants';
import { YouTubeQuotaService } from './youtube-quota.service';
import {
  classifyMusicVideo,
  computeMusicQualityScore,
  decodeHtmlEntities,
  isLikelyMusicVideo,
  parseArtistAndTitle,
  parseIso8601Duration,
} from './youtube-classifier.util';
import {
  YouTubeArtistSummary,
  YouTubeErrorCode,
  YouTubeMusicItem,
  YouTubeSearchResponse,
} from './youtube.types';

const YT_API_BASE = 'https://www.googleapis.com/youtube/v3';

// Unified TTL exports (all sourced from single CACHE_TTL policy)
export const SEARCH_CACHE_TTL_SEC = CACHE_TTL.SEARCH_RESULTS; // 2 hours (1-6h policy)
export const POPULAR_CACHE_TTL_SEC = CACHE_TTL.TRENDING; // 2 hours (1-3h policy)
export const DISCOVERY_CATEGORY_TTL_SEC = CACHE_TTL.DISCOVERY_CATEGORY; // 8 hours (6-12h policy)
export const VIDEO_META_CACHE_TTL_SEC = CACHE_TTL.VIDEO_METADATA; // 12 hours (<= 24h YouTube policy)
export const STALE_FALLBACK_TTL_SEC = CACHE_TTL.STALE_FALLBACK; // 24 hours max
export const CANDIDATE_POOL_TTL_SEC = CACHE_TTL.CANDIDATE_POOL; // 8 hours

interface RawYtVideoItem {
  id: string;
  snippet?: {
    title?: string;
    description?: string;
    channelId?: string;
    channelTitle?: string;
    publishedAt?: string;
    tags?: string[];
    defaultAudioLanguage?: string;
    defaultLanguage?: string;
    thumbnails?: {
      high?: { url?: string };
      medium?: { url?: string };
      default?: { url?: string };
      maxres?: { url?: string };
    };
  };
  contentDetails?: {
    duration?: string;
    regionRestriction?: {
      allowed?: string[];
      blocked?: string[];
    };
  };
  status?: {
    embeddable?: boolean;
    privacyStatus?: string;
    uploadStatus?: string;
  };
  statistics?: {
    viewCount?: string;
    likeCount?: string;
  };
}

/**
 * Normalizes search phrases so equivalent queries ("  Mirbek   Atabekov! " vs "mirbek atabekov")
 * share the exact same Redis cache entry and deduplication key.
 */
export function normalizeSearchQuery(raw: string): string {
  return raw
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[!?,.;:'"`()[\]{}]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isQuotaErrorResponse(status: number, bodyText: string): boolean {
  if (status === 429) return true;
  if (status === 403) {
    const lower = bodyText.toLowerCase();
    return (
      lower.includes('quotaexceeded') ||
      lower.includes('dailylimitexceeded') ||
      lower.includes('ratelimitexceeded') ||
      lower.includes('quota')
    );
  }
  return false;
}

@Injectable()
export class YouTubeService {
  private readonly logger = new Logger(YouTubeService.name);
  private readonly inFlight = new Map<string, Promise<unknown>>();

  constructor(
    private readonly config: ConfigService,
    private readonly cache: CacheService,
    private readonly quota: YouTubeQuotaService,
  ) {}

  private getApiKey(): string {
    return this.config.get<string>('YOUTUBE_API_KEY', '').trim();
  }

  isConfigured(): boolean {
    return this.quota.isConfigured();
  }

  getQuotaStatus() {
    return this.quota.getStatus();
  }

  private async coalesce<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const existing = this.inFlight.get(key) as Promise<T> | undefined;
    if (existing) {
      await this.quota.recordDeduplicated();
      this.cache.recordDeduplicated(1);
      return existing;
    }
    const promise = fn().finally(() => {
      this.inFlight.delete(key);
    });
    this.inFlight.set(key, promise);
    return promise;
  }

  /**
   * Feeds fetched music items into the shared transient Discovery candidate pool
   * so Smart Shuffle can reuse them with ZERO extra search.list calls.
   */
  async addToCandidatePool(items: YouTubeMusicItem[], bucketKeys: string[] = []): Promise<void> {
    if (!items.length) return;
    const keys = Array.from(new Set(['all', ...bucketKeys.filter(Boolean)]));

    for (const bucket of keys) {
      const cacheKey = `${CACHE_PREFIX.POOL}${bucket.toLowerCase()}`;
      const existing = (await this.cache.get<YouTubeMusicItem[]>(cacheKey)) || [];
      const mergedMap = new Map<string, YouTubeMusicItem>();
      for (const item of items) mergedMap.set(item.videoId, item);
      for (const item of existing) {
        if (!mergedMap.has(item.videoId)) mergedMap.set(item.videoId, item);
      }
      const capped = Array.from(mergedMap.values()).slice(0, 150);
      await this.cache.set(cacheKey, capped, CANDIDATE_POOL_TTL_SEC, 'discovery');
    }
  }

  async getCandidatePool(buckets: string[]): Promise<YouTubeMusicItem[]> {
    const map = new Map<string, YouTubeMusicItem>();
    for (const bucket of buckets) {
      const items = await this.cache.get<YouTubeMusicItem[]>(
        `${CACHE_PREFIX.POOL}${bucket.toLowerCase()}`,
      );
      if (items?.length) {
        for (const item of items) {
          if (!map.has(item.videoId)) map.set(item.videoId, item);
        }
      }
    }
    return Array.from(map.values());
  }

  private mapRawVideoToMusicItem(
    raw: RawYtVideoItem,
    hints?: { genre?: string; countryCode?: string; language?: string; category?: string },
  ): YouTubeMusicItem {
    const snippet = raw.snippet || {};
    const rawTitle = decodeHtmlEntities(snippet.title || 'Untitled');
    const channelTitle = decodeHtmlEntities(snippet.channelTitle || 'YouTube');
    const { artist, title } = parseArtistAndTitle(rawTitle, channelTitle);
    const classification = classifyMusicVideo({
      rawTitle,
      channelTitle,
      description: snippet.description,
    });
    const durationSec = parseIso8601Duration(raw.contentDetails?.duration);
    const embeddable = raw.status?.embeddable !== false;
    const isPublic = !raw.status?.privacyStatus || raw.status.privacyStatus === 'public';
    const restricted =
      Boolean(raw.contentDetails?.regionRestriction?.blocked?.length) &&
      hints?.countryCode &&
      raw.contentDetails?.regionRestriction?.blocked?.includes(hints.countryCode.toUpperCase());

    const availability = !isPublic
      ? 'UNAVAILABLE'
      : !embeddable
        ? 'UNEMBEDDABLE'
        : restricted
          ? 'REGION_RESTRICTED'
          : 'AVAILABLE';

    const thumbs = snippet.thumbnails || {};
    const thumbnailUrl =
      thumbs.high?.url ||
      thumbs.medium?.url ||
      thumbs.default?.url ||
      `https://i.ytimg.com/vi/${raw.id}/hqdefault.jpg`;
    const thumbnailHighUrl = thumbs.maxres?.url || thumbs.high?.url || thumbnailUrl;

    return {
      videoId: raw.id,
      title,
      rawTitle,
      artist,
      channelId: snippet.channelId || '',
      channelTitle,
      thumbnailUrl,
      thumbnailHighUrl,
      durationSec,
      publishedAt: snippet.publishedAt || new Date().toISOString(),
      contentType: classification.contentType,
      contentTypeLabel: classification.contentTypeLabel,
      verifiedOfficial: classification.verifiedOfficial,
      availability,
      embeddable,
      youtubeUrl: `https://www.youtube.com/watch?v=${raw.id}`,
      genre: hints?.genre || null,
      countryCode: hints?.countryCode || null,
      language:
        hints?.language ||
        snippet.defaultAudioLanguage?.slice(0, 2) ||
        snippet.defaultLanguage?.slice(0, 2) ||
        null,
      category: hints?.category || null,
      tags: (snippet.tags || []).slice(0, 10),
      descriptionSnippet: snippet.description?.slice(0, 240) || undefined,
      viewCount: raw.statistics?.viewCount ? Number(raw.statistics.viewCount) || 0 : undefined,
      likeCount: raw.statistics?.likeCount ? Number(raw.statistics.likeCount) || 0 : undefined,
      metadataFetchedAt: new Date().toISOString(),
    };
  }

  /**
   * Batch fetch video metadata via videos.list (1 quota unit per up to 50 videos).
   */
  async getVideosByIds(
    videoIds: string[],
    hints?: { genre?: string; countryCode?: string; language?: string; category?: string },
  ): Promise<YouTubeMusicItem[]> {
    const cleanIds = Array.from(
      new Set(videoIds.map((id) => id.trim()).filter((id) => /^[a-zA-Z0-9_-]{6,20}$/.test(id))),
    ).slice(0, 50);

    if (cleanIds.length === 0) return [];

    const results = new Map<string, YouTubeMusicItem>();
    const missing: string[] = [];

    for (const id of cleanIds) {
      const cached = await this.cache.get<YouTubeMusicItem>(`${CACHE_PREFIX.VIDEO_META}${id}`, {
        namespace: 'videoMeta',
        apiCallsSavedOnHit: 0,
      });
      if (cached) {
        await this.quota.recordCacheHit();
        results.set(id, {
          ...cached,
          genre: cached.genre || hints?.genre || null,
          countryCode: cached.countryCode || hints?.countryCode || null,
          language: cached.language || hints?.language || null,
          category: cached.category || hints?.category || null,
        });
      } else {
        missing.push(id);
      }
    }

    if (missing.length === 0 && cleanIds.length > 0) {
      // Every videoId was already cached -> saved 1 videos.list API call!
      this.cache.recordYouTubeApiCallSaved(1);
    }

    if (missing.length > 0 && this.isConfigured()) {
      const check = await this.quota.canExecute('videos.list');
      if (check.allowed) {
        const batchKey = `yt:videos:batch:${missing.sort().join(',')}`;
        const fetched = await this.coalesce(batchKey, async () => {
          const url = new URL(`${YT_API_BASE}/videos`);
          url.searchParams.set('part', 'snippet,contentDetails,status,statistics');
          url.searchParams.set('id', missing.join(','));
          url.searchParams.set('key', this.getApiKey());

          const res = await fetch(url.toString());
          if (!res.ok) {
            const body = await res.text().catch(() => '');
            if (isQuotaErrorResponse(res.status, body)) {
              await this.quota.recordQuotaExceededError(res.status, 'videos.list');
            } else {
              this.logger.warn(`YouTube videos.list failed (${res.status}): ${body.slice(0, 200)}`);
            }
            return [] as YouTubeMusicItem[];
          }

          await this.quota.recordSpend('videos.list', `${missing.length} ids`);
          const json = (await res.json()) as { items?: RawYtVideoItem[] };
          const items = (json.items || []).map((raw) => this.mapRawVideoToMusicItem(raw, hints));
          for (const item of items) {
            await this.cache.set(
              `${CACHE_PREFIX.VIDEO_META}${item.videoId}`,
              item,
              VIDEO_META_CACHE_TTL_SEC,
              'videoMeta',
            );
          }
          return items;
        });

        for (const item of fetched) {
          results.set(item.videoId, item);
        }
      }
    }

    return cleanIds
      .map((id) => results.get(id))
      .filter((item): item is YouTubeMusicItem => Boolean(item));
  }

  /**
   * Centralized, normalized, deduplicated, quota-protected YouTube search.list.
   * - Normalizes query phrases so duplicate searches share the same Redis entry.
   * - Caches for 45 minutes (30-60 min policy) + 24h stale fallback on QUOTA_EXCEEDED.
   * - Never retries on 429 / quotaExceeded.
   */
  async searchMusic(params: {
    query: string;
    regionCode?: string;
    relevanceLanguage?: string;
    maxResults?: number;
    pageToken?: string;
    order?: 'relevance' | 'date' | 'viewCount' | 'rating';
    contentTypeFilter?: VideoContentType;
    genreHint?: string;
    categoryHint?: string;
    cacheTtlSec?: number;
    cacheNamespace?: CacheNamespace;
    allowLongLive?: boolean;
  }): Promise<YouTubeSearchResponse> {
    const rawQuery = (params.query || '').trim();
    const normalized = normalizeSearchQuery(rawQuery);
    const maxResults = Math.min(25, Math.max(5, params.maxResults || 16));
    const regionCode = params.regionCode?.toUpperCase().slice(0, 2) || undefined;
    const language = params.relevanceLanguage?.toLowerCase().slice(0, 2) || undefined;
    const order = params.order || 'relevance';
    const cacheTtlSec = params.cacheTtlSec ?? SEARCH_CACHE_TTL_SEC;
    const ns: CacheNamespace = params.cacheNamespace ?? 'search';

    if (normalized.length < 2) {
      return {
        query: rawQuery,
        normalizedQuery: normalized,
        items: [],
        nextPageToken: null,
        prevPageToken: null,
        totalResults: 0,
        regionCode,
        language,
        fetchedAt: new Date().toISOString(),
        cached: false,
        apiConfigured: this.isConfigured(),
        quotaExceeded: false,
        errorCode: null,
      };
    }

    const baseKey = `${encodeURIComponent(normalized)}:${regionCode || 'ANY'}:${language || 'ANY'}:${order}:${maxResults}:${params.pageToken || 'p1'}:${params.contentTypeFilter || 'ALL'}`;
    const prefix = ns === 'discovery' ? CACHE_PREFIX.DISCOVERY : CACHE_PREFIX.SEARCH;
    const cacheKey = `${prefix}${baseKey}`;
    const staleKey = `${CACHE_PREFIX.STALE}search:${baseKey}`;

    // 1. Fresh centralized cache hit -> 0 YouTube quota spent!
    const cached = await this.cache.get<YouTubeSearchResponse>(cacheKey, {
      namespace: ns,
      apiCallsSavedOnHit: 1,
    });
    if (cached) {
      await this.quota.recordCacheHit();
      return { ...cached, cached: true, errorCode: null };
    }

    // 2. API Key check
    if (!this.isConfigured()) {
      return {
        query: rawQuery,
        normalizedQuery: normalized,
        items: [],
        nextPageToken: null,
        prevPageToken: null,
        totalResults: 0,
        regionCode,
        language,
        fetchedAt: new Date().toISOString(),
        cached: false,
        apiConfigured: false,
        quotaExceeded: false,
        errorCode: 'API_NOT_CONFIGURED',
        warning:
          'YouTube Data API v3 key is not configured. Set YOUTUBE_API_KEY in apps/api/.env.',
      };
    }

    // 3. Quota protection & 429 circuit breaker check BEFORE calling Google!
    const check = await this.quota.canExecute('search.list');
    if (!check.allowed) {
      const stale = await this.cache.get<YouTubeSearchResponse>(staleKey);
      if (stale && stale.items.length > 0) {
        await this.quota.recordCacheHit();
        return {
          ...stale,
          cached: true,
          staleFallback: true,
          quotaExceeded: true,
          errorCode: 'QUOTA_EXCEEDED',
          warning: `${check.reason} Showing previously cached results.`,
        };
      }
      return {
        query: rawQuery,
        normalizedQuery: normalized,
        items: [],
        nextPageToken: null,
        prevPageToken: null,
        totalResults: 0,
        regionCode,
        language,
        fetchedAt: new Date().toISOString(),
        cached: false,
        apiConfigured: true,
        quotaExceeded: true,
        errorCode: 'QUOTA_EXCEEDED',
        warning: `${check.reason} New search queries are paused until Google resets the daily quota (00:00 Pacific Time).`,
      };
    }

    // 4. In-flight request deduplication (concurrent users share 1 API call!)
    return this.coalesce(cacheKey, async () => {
      // Double-check cache in case an earlier coalesced call just populated it
      const postCoalesceCache = await this.cache.get<YouTubeSearchResponse>(cacheKey);
      if (postCoalesceCache) {
        await this.quota.recordCacheHit();
        return { ...postCoalesceCache, cached: true, errorCode: null };
      }

      const url = new URL(`${YT_API_BASE}/search`);
      url.searchParams.set('part', 'snippet');
      url.searchParams.set('type', 'video');
      url.searchParams.set('videoCategoryId', '10');
      url.searchParams.set('videoEmbeddable', 'true');
      url.searchParams.set('safeSearch', 'none');
      url.searchParams.set('q', normalized);
      url.searchParams.set('maxResults', String(maxResults));
      url.searchParams.set('order', order);
      if (regionCode) url.searchParams.set('regionCode', regionCode);
      if (language) url.searchParams.set('relevanceLanguage', language);
      if (params.pageToken) url.searchParams.set('pageToken', params.pageToken);
      url.searchParams.set('key', this.getApiKey());

      try {
        const res = await fetch(url.toString());

        if (!res.ok) {
          const text = await res.text().catch(() => '');
          if (isQuotaErrorResponse(res.status, text)) {
            // Immediately trip circuit breaker — NEVER retry on 429/quotaExceeded!
            await this.quota.recordQuotaExceededError(res.status, 'search.list');
            const stale = await this.cache.get<YouTubeSearchResponse>(staleKey);
            if (stale && stale.items.length > 0) {
              return {
                ...stale,
                cached: true,
                staleFallback: true,
                quotaExceeded: true,
                errorCode: 'QUOTA_EXCEEDED' as YouTubeErrorCode,
                warning:
                  'YouTube API daily quota exceeded (QUOTA_EXCEEDED). Showing cached results; new searches paused until daily reset.',
              };
            }
            return {
              query: rawQuery,
              normalizedQuery: normalized,
              items: [],
              nextPageToken: null,
              prevPageToken: null,
              totalResults: 0,
              regionCode,
              language,
              fetchedAt: new Date().toISOString(),
              cached: false,
              apiConfigured: true,
              quotaExceeded: true,
              errorCode: 'QUOTA_EXCEEDED' as YouTubeErrorCode,
              warning:
                'YouTube Data API daily quota exceeded (QUOTA_EXCEEDED). New search queries are paused until Google resets the daily quota (00:00 Pacific Time).',
            };
          }

          this.logger.warn(`YouTube search.list error (${res.status}): ${text.slice(0, 240)}`);
          return {
            query: rawQuery,
            normalizedQuery: normalized,
            items: [],
            nextPageToken: null,
            prevPageToken: null,
            totalResults: 0,
            regionCode,
            language,
            fetchedAt: new Date().toISOString(),
            cached: false,
            apiConfigured: true,
            quotaExceeded: false,
            errorCode: 'UPSTREAM_ERROR' as YouTubeErrorCode,
            warning: `YouTube API returned HTTP ${res.status}.`,
          };
        }

        await this.quota.recordSpend('search.list', normalized.slice(0, 40));

        const json = (await res.json()) as {
          items?: Array<{ id?: { videoId?: string } }>;
          nextPageToken?: string;
          prevPageToken?: string;
          pageInfo?: { totalResults?: number };
        };

        const videoIds = (json.items || [])
          .map((i) => i.id?.videoId)
          .filter((id): id is string => Boolean(id));

        const enriched = await this.getVideosByIds(videoIds, {
          genre: params.genreHint,
          countryCode: regionCode,
          language,
          category: params.categoryHint,
        });

        let filtered = enriched.filter((item) =>
          isLikelyMusicVideo({
            durationSec: item.durationSec,
            rawTitle: item.rawTitle,
            embeddable: item.embeddable,
            allowLongLive: params.allowLongLive,
          }),
        );

        if (params.contentTypeFilter) {
          filtered = filtered.filter((item) => item.contentType === params.contentTypeFilter);
        }

        if (order !== 'date' && filtered.length > 1) {
          filtered = filtered
            .map((item, idx) => ({
              item,
              rankScore:
                computeMusicQualityScore(item) + Math.max(0, 12 - idx * 0.6),
            }))
            .sort((a, b) => b.rankScore - a.rankScore)
            .map((entry) => entry.item);
        }

        const payload: YouTubeSearchResponse = {
          query: rawQuery,
          normalizedQuery: normalized,
          items: filtered,
          nextPageToken: json.nextPageToken || null,
          prevPageToken: json.prevPageToken || null,
          totalResults: json.pageInfo?.totalResults ?? filtered.length,
          regionCode,
          language,
          fetchedAt: new Date().toISOString(),
          cached: false,
          apiConfigured: true,
          quotaExceeded: false,
          errorCode: null,
        };

        await this.cache.set(cacheKey, payload, cacheTtlSec, ns);
        if (filtered.length > 0) {
          await this.cache.set(staleKey, payload, STALE_FALLBACK_TTL_SEC, ns);
          await this.addToCandidatePool(filtered, [
            regionCode ? `region:${regionCode}` : '',
            params.genreHint ? `genre:${params.genreHint}` : '',
            params.categoryHint ? `cat:${params.categoryHint}` : '',
          ]);
        }

        return payload;
      } catch (err) {
        this.logger.error(`YouTube search network error: ${(err as Error).message}`);
        return {
          query: rawQuery,
          normalizedQuery: normalized,
          items: [],
          nextPageToken: null,
          prevPageToken: null,
          totalResults: 0,
          regionCode,
          language,
          fetchedAt: new Date().toISOString(),
          cached: false,
          apiConfigured: true,
          quotaExceeded: false,
          errorCode: 'NETWORK_ERROR' as YouTubeErrorCode,
          warning: 'Unable to reach YouTube Data API right now.',
        };
      }
    });
  }

  /**
   * Fetch official YouTube Most Popular Music videos for a region (costs ONLY 1 quota unit!).
   * Cached for 8 hours (within 6-12 hour policy) + 24h stale fallback on QUOTA_EXCEEDED.
   */
  async getMostPopularMusic(params: {
    regionCode?: string;
    maxResults?: number;
    pageToken?: string;
    fallbackQuery?: string;
    fallbackLanguage?: string;
    categoryHint?: string;
    allowSearchFallback?: boolean;
  }): Promise<{
    items: YouTubeMusicItem[];
    nextPageToken: string | null;
    updatedAt: string;
    sourceType: 'youtube_most_popular' | 'youtube_regional_discovery';
    regionCode: string;
    cached: boolean;
    staleFallback?: boolean;
    apiConfigured: boolean;
    quotaExceeded: boolean;
    errorCode: YouTubeErrorCode;
    warning?: string;
  }> {
    const regionCode = (params.regionCode || 'US').toUpperCase().slice(0, 2);
    const requestedLimit = Math.min(25, Math.max(5, params.maxResults || 20));
    const fetchMaxResults = 25; // Always fetch 25 (same 1 unit!) so Home, Popular & Smart Shuffle share 1 cache entry!
    const baseKey = `${regionCode}:${params.pageToken || 'p1'}`;
    const cacheKey = `${CACHE_PREFIX.TRENDING}${baseKey}`;
    const staleKey = `${CACHE_PREFIX.STALE}trending:${baseKey}`;

    type PopularPayload = {
      items: YouTubeMusicItem[];
      nextPageToken: string | null;
      updatedAt: string;
      sourceType: 'youtube_most_popular' | 'youtube_regional_discovery';
      regionCode: string;
      cached: boolean;
      staleFallback?: boolean;
      apiConfigured: boolean;
      quotaExceeded: boolean;
      errorCode: YouTubeErrorCode;
      warning?: string;
    };

    const cached = await this.cache.get<PopularPayload>(cacheKey, {
      namespace: 'discovery',
      apiCallsSavedOnHit: 1,
    });
    if (cached) {
      await this.quota.recordCacheHit();
      return { ...cached, items: cached.items.slice(0, requestedLimit), cached: true };
    }

    if (!this.isConfigured()) {
      return {
        items: [],
        nextPageToken: null,
        updatedAt: new Date().toISOString(),
        sourceType: 'youtube_most_popular',
        regionCode,
        cached: false,
        apiConfigured: false,
        quotaExceeded: false,
        errorCode: 'API_NOT_CONFIGURED',
        warning: 'YouTube Data API v3 key is not configured.',
      };
    }

    const check = await this.quota.canExecute('videos.list(mostPopular)');
    if (!check.allowed) {
      const stale = await this.cache.get<PopularPayload>(staleKey);
      if (stale && stale.items.length > 0) {
        await this.quota.recordCacheHit();
        return {
          ...stale,
          cached: true,
          staleFallback: true,
          quotaExceeded: true,
          errorCode: 'QUOTA_EXCEEDED',
          warning: `${check.reason} Showing previously cached chart.`,
        };
      }
      return {
        items: [],
        nextPageToken: null,
        updatedAt: new Date().toISOString(),
        sourceType: 'youtube_most_popular',
        regionCode,
        cached: false,
        apiConfigured: true,
        quotaExceeded: true,
        errorCode: 'QUOTA_EXCEEDED',
        warning: check.reason,
      };
    }

    return this.coalesce(cacheKey, async () => {
      const url = new URL(`${YT_API_BASE}/videos`);
      url.searchParams.set('part', 'snippet,contentDetails,status,statistics');
      url.searchParams.set('chart', 'mostPopular');
      url.searchParams.set('videoCategoryId', '10');
      url.searchParams.set('regionCode', regionCode);
      url.searchParams.set('maxResults', String(fetchMaxResults));
      if (params.pageToken) url.searchParams.set('pageToken', params.pageToken);
      url.searchParams.set('key', this.getApiKey());

      try {
        const res = await fetch(url.toString());

        if (!res.ok) {
          const text = await res.text().catch(() => '');
          if (isQuotaErrorResponse(res.status, text)) {
            await this.quota.recordQuotaExceededError(res.status, 'videos.list(mostPopular)');
            const stale = await this.cache.get<PopularPayload>(staleKey);
            if (stale && stale.items.length > 0) {
              return {
                ...stale,
                cached: true,
                staleFallback: true,
                quotaExceeded: true,
                errorCode: 'QUOTA_EXCEEDED' as YouTubeErrorCode,
                warning: 'YouTube API quota exceeded (QUOTA_EXCEEDED). Showing cached chart.',
              };
            }
            return {
              items: [],
              nextPageToken: null,
              updatedAt: new Date().toISOString(),
              sourceType: 'youtube_most_popular' as const,
              regionCode,
              cached: false,
              apiConfigured: true,
              quotaExceeded: true,
              errorCode: 'QUOTA_EXCEEDED' as YouTubeErrorCode,
              warning: 'YouTube Data API daily quota exceeded (QUOTA_EXCEEDED).',
            };
          }
        } else {
          await this.quota.recordSpend('videos.list(mostPopular)', regionCode);
          const json = (await res.json()) as {
            items?: RawYtVideoItem[];
            nextPageToken?: string;
          };
          const rawItems = (json.items || [])
            .map((raw) =>
              this.mapRawVideoToMusicItem(raw, {
                countryCode: regionCode,
                category: params.categoryHint || `popular-${regionCode.toLowerCase()}`,
              }),
            )
            .filter((item) =>
              isLikelyMusicVideo({
                durationSec: item.durationSec,
                rawTitle: item.rawTitle,
                embeddable: item.embeddable,
              }),
            );

          // Rank popular tracks by genuine music quality + chart position so official hits lead
          // and low-effort reuploads/memes sink below.
          const items = rawItems
            .map((item, idx) => ({
              item,
              rankScore: computeMusicQualityScore(item) + Math.max(0, 10 - idx * 0.45),
            }))
            .sort((a, b) => b.rankScore - a.rankScore)
            .map((entry) => entry.item);

          if (items.length > 0) {
            const payload: PopularPayload = {
              items,
              nextPageToken: json.nextPageToken || null,
              updatedAt: new Date().toISOString(),
              sourceType: 'youtube_most_popular',
              regionCode,
              cached: false,
              apiConfigured: true,
              quotaExceeded: false,
              errorCode: null,
            };
            await this.cache.set(cacheKey, payload, POPULAR_CACHE_TTL_SEC, 'discovery');
            await this.cache.set(staleKey, payload, STALE_FALLBACK_TTL_SEC, 'discovery');
            for (const item of items) {
              await this.cache.set(
                `${CACHE_PREFIX.VIDEO_META}${item.videoId}`,
                item,
                VIDEO_META_CACHE_TTL_SEC,
                'videoMeta',
              );
            }
            await this.addToCandidatePool(items, [
              `region:${regionCode}`,
              params.categoryHint ? `cat:${params.categoryHint}` : '',
            ]);
            return { ...payload, items: payload.items.slice(0, requestedLimit) };
          }
        }

        // Only fall back to search.list if explicitly enabled (and cache for 8 hours!)
        if (params.fallbackQuery && params.allowSearchFallback !== false) {
          const fallback = await this.searchMusic({
            query: params.fallbackQuery,
            regionCode,
            relevanceLanguage: params.fallbackLanguage,
            maxResults: requestedLimit,
            pageToken: params.pageToken,
            categoryHint: params.categoryHint,
            cacheTtlSec: POPULAR_CACHE_TTL_SEC,
          });
          const payload: PopularPayload = {
            items: fallback.items,
            nextPageToken: fallback.nextPageToken,
            updatedAt: fallback.fetchedAt,
            sourceType: 'youtube_regional_discovery',
            regionCode,
            cached: fallback.cached,
            staleFallback: fallback.staleFallback,
            apiConfigured: fallback.apiConfigured,
            quotaExceeded: fallback.quotaExceeded,
            errorCode: fallback.errorCode,
            warning: fallback.warning,
          };
          if (payload.items.length > 0) {
            await this.cache.set(cacheKey, payload, POPULAR_CACHE_TTL_SEC);
            await this.cache.set(staleKey, payload, STALE_FALLBACK_TTL_SEC);
          }
          return payload;
        }

        return {
          items: [],
          nextPageToken: null,
          updatedAt: new Date().toISOString(),
          sourceType: 'youtube_most_popular',
          regionCode,
          cached: false,
          apiConfigured: true,
          quotaExceeded: false,
          errorCode: null,
          warning: `YouTube Most Popular chart is not available for region ${regionCode}.`,
        };
      } catch (err) {
        this.logger.warn(`YouTube mostPopular error (${regionCode}): ${(err as Error).message}`);
        return {
          items: [],
          nextPageToken: null,
          updatedAt: new Date().toISOString(),
          sourceType: 'youtube_most_popular',
          regionCode,
          cached: false,
          apiConfigured: true,
          quotaExceeded: false,
          errorCode: 'NETWORK_ERROR',
          warning: 'Unable to reach YouTube Data API.',
        };
      }
    });
  }

  async getChannelSummary(channelId: string): Promise<YouTubeArtistSummary | null> {
    if (!channelId) return null;
    const cacheKey = `${CACHE_PREFIX.VIDEO_META}channel:${channelId}`;
    const cached = await this.cache.get<YouTubeArtistSummary>(cacheKey, {
      namespace: 'videoMeta',
      apiCallsSavedOnHit: 1,
    });
    if (cached) {
      await this.quota.recordCacheHit();
      return cached;
    }

    const check = await this.quota.canExecute('channels.list');
    if (!this.isConfigured() || !check.allowed) {
      return null;
    }

    return this.coalesce(cacheKey, async () => {
      const url = new URL(`${YT_API_BASE}/channels`);
      url.searchParams.set('part', 'snippet');
      url.searchParams.set('id', channelId);
      url.searchParams.set('key', this.getApiKey());

      try {
        const res = await fetch(url.toString());
        if (!res.ok) {
          const text = await res.text().catch(() => '');
          if (isQuotaErrorResponse(res.status, text)) {
            await this.quota.recordQuotaExceededError(res.status, 'channels.list');
          }
          return null;
        }
        await this.quota.recordSpend('channels.list', channelId);
        const json = (await res.json()) as {
          items?: Array<{
            id: string;
            snippet?: {
              title?: string;
              description?: string;
              country?: string;
              thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
            };
          }>;
        };
        const item = json.items?.[0];
        if (!item) return null;
        const summary: YouTubeArtistSummary = {
          channelId: item.id,
          name: decodeHtmlEntities(item.snippet?.title || 'Artist'),
          thumbnailUrl:
            item.snippet?.thumbnails?.high?.url || item.snippet?.thumbnails?.medium?.url || null,
          description: item.snippet?.description?.slice(0, 500) || null,
          country: item.snippet?.country || null,
          youtubeChannelUrl: `https://www.youtube.com/channel/${item.id}`,
        };
        await this.cache.set(cacheKey, summary, VIDEO_META_CACHE_TTL_SEC);
        return summary;
      } catch {
        return null;
      }
    });
  }

  async searchAlbumPlaylists(params: {
    query: string;
    regionCode?: string;
    maxResults?: number;
  }): Promise<
    Array<{
      albumKey: string;
      title: string;
      artistName: string;
      channelId: string;
      thumbnailUrl: string;
      publishedAt: string;
      youtubePlaylistUrl: string;
    }>
  > {
    const normalized = normalizeSearchQuery(params.query || '');
    if (normalized.length < 2 || !this.isConfigured()) return [];

    const maxResults = Math.min(10, params.maxResults || 6);
    const cacheKey = `${CACHE_PREFIX.SEARCH}albums:${encodeURIComponent(normalized)}:${params.regionCode || 'ANY'}`;
    const cached = await this.cache.get<
      Array<{
        albumKey: string;
        title: string;
        artistName: string;
        channelId: string;
        thumbnailUrl: string;
        publishedAt: string;
        youtubePlaylistUrl: string;
      }>
    >(cacheKey, { namespace: 'search', apiCallsSavedOnHit: 1 });
    if (cached) {
      await this.quota.recordCacheHit();
      return cached;
    }

    const check = await this.quota.canExecute('search.list(playlist)');
    if (!check.allowed) return [];

    return this.coalesce(cacheKey, async () => {
      const url = new URL(`${YT_API_BASE}/search`);
      url.searchParams.set('part', 'snippet');
      url.searchParams.set('type', 'playlist');
      url.searchParams.set('q', `${normalized} full album`);
      url.searchParams.set('maxResults', String(maxResults));
      if (params.regionCode) url.searchParams.set('regionCode', params.regionCode);
      url.searchParams.set('key', this.getApiKey());

      try {
        const res = await fetch(url.toString());
        if (!res.ok) {
          const text = await res.text().catch(() => '');
          if (isQuotaErrorResponse(res.status, text)) {
            await this.quota.recordQuotaExceededError(res.status, 'search.list(playlist)');
          }
          return [];
        }
        await this.quota.recordSpend('search.list(playlist)', normalized.slice(0, 40));
        const json = (await res.json()) as {
          items?: Array<{
            id?: { playlistId?: string };
            snippet?: {
              title?: string;
              channelId?: string;
              channelTitle?: string;
              publishedAt?: string;
              thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
            };
          }>;
        };

        const albums = (json.items || [])
          .filter((i) => i.id?.playlistId)
          .map((i) => ({
            albumKey: `ytpl:${i.id!.playlistId!}`,
            title: decodeHtmlEntities(i.snippet?.title || 'Album'),
            artistName: decodeHtmlEntities(i.snippet?.channelTitle || 'Artist'),
            channelId: i.snippet?.channelId || '',
            thumbnailUrl:
              i.snippet?.thumbnails?.high?.url || i.snippet?.thumbnails?.medium?.url || '',
            publishedAt: i.snippet?.publishedAt || '',
            youtubePlaylistUrl: `https://www.youtube.com/playlist?list=${i.id!.playlistId!}`,
          }));

        await this.cache.set(cacheKey, albums, SEARCH_CACHE_TTL_SEC);
        return albums;
      } catch {
        return [];
      }
    });
  }
}
