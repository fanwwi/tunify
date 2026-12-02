import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { VideoContentType } from '@prisma/client';
import { CacheService } from '../../cache/cache.service';
import { YouTubeQuotaService } from './youtube-quota.service';
import {
  classifyMusicVideo,
  decodeHtmlEntities,
  isLikelyMusicVideo,
  parseArtistAndTitle,
  parseIso8601Duration,
} from './youtube-classifier.util';
import {
  YouTubeArtistSummary,
  YouTubeMusicItem,
  YouTubeSearchResponse,
} from './youtube.types';

const YT_API_BASE = 'https://www.googleapis.com/youtube/v3';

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
      return existing;
    }
    const promise = fn().finally(() => {
      this.inFlight.delete(key);
    });
    this.inFlight.set(key, promise);
    return promise;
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
      metadataFetchedAt: new Date().toISOString(),
    };
  }

  /**
   * Batch fetch video metadata using YouTube Data API v3 videos.list (1 quota unit per up to 50 videos).
   * Cached transiently (6 hours) — compliant with YouTube API freshness policies.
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
      const cached = await this.cache.get<YouTubeMusicItem>(`yt:video:${id}`);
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

    if (missing.length > 0 && this.isConfigured()) {
      const canSpend = await this.quota.canSpend(1, true);
      if (canSpend) {
        const batchKey = `yt:videos:batch:${missing.sort().join(',')}`;
        const fetched = await this.coalesce(batchKey, async () => {
          const url = new URL(`${YT_API_BASE}/videos`);
          url.searchParams.set('part', 'snippet,contentDetails,status');
          url.searchParams.set('id', missing.join(','));
          url.searchParams.set('key', this.getApiKey());

          const res = await fetch(url.toString());
          await this.quota.recordSpend(1, 'videos.list');
          if (!res.ok) {
            const body = await res.text().catch(() => '');
            this.logger.warn(`YouTube videos.list failed (${res.status}): ${body.slice(0, 200)}`);
            return [] as YouTubeMusicItem[];
          }

          const json = (await res.json()) as { items?: RawYtVideoItem[] };
          const items = (json.items || []).map((raw) => this.mapRawVideoToMusicItem(raw, hints));
          for (const item of items) {
            await this.cache.set(`yt:video:${item.videoId}`, item, 6 * 60 * 60);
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
   * Search music videos via official YouTube Data API v3 search.list + videos.list enrichment.
   * Implements transient caching, in-flight deduplication, quota soft-limits, and music filtering.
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
    allowLongLive?: boolean;
  }): Promise<YouTubeSearchResponse> {
    const query = params.query.trim();
    const maxResults = Math.min(25, Math.max(5, params.maxResults || 16));
    const regionCode = params.regionCode?.toUpperCase().slice(0, 2) || undefined;
    const language = params.relevanceLanguage?.toLowerCase().slice(0, 2) || undefined;
    const order = params.order || 'relevance';
    const cacheTtlSec = params.cacheTtlSec ?? 25 * 60; // 25 min transient cache

    if (!query) {
      return {
        query: '',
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
      };
    }

    const cacheKey = `yt:search:${encodeURIComponent(query.toLowerCase())}:${regionCode || 'ANY'}:${language || 'ANY'}:${order}:${maxResults}:${params.pageToken || 'p1'}:${params.contentTypeFilter || 'ALL'}`;
    const cached = await this.cache.get<YouTubeSearchResponse>(cacheKey);
    if (cached) {
      await this.quota.recordCacheHit();
      return { ...cached, cached: true };
    }

    if (!this.isConfigured()) {
      return {
        query,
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
        warning:
          'YouTube Data API v3 key is not configured. Set YOUTUBE_API_KEY in apps/api/.env to enable live YouTube music discovery.',
      };
    }

    const canSpend = await this.quota.canSpend(101);
    if (!canSpend) {
      return {
        query,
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
        warning:
          'Daily YouTube Data API soft quota reached. Showing cached results only until quota resets.',
      };
    }

    return this.coalesce(cacheKey, async () => {
      const url = new URL(`${YT_API_BASE}/search`);
      url.searchParams.set('part', 'snippet');
      url.searchParams.set('type', 'video');
      url.searchParams.set('videoCategoryId', '10'); // Music category
      url.searchParams.set('videoEmbeddable', 'true');
      url.searchParams.set('safeSearch', 'none');
      url.searchParams.set('q', query);
      url.searchParams.set('maxResults', String(maxResults));
      url.searchParams.set('order', order);
      if (regionCode) url.searchParams.set('regionCode', regionCode);
      if (language) url.searchParams.set('relevanceLanguage', language);
      if (params.pageToken) url.searchParams.set('pageToken', params.pageToken);
      url.searchParams.set('key', this.getApiKey());

      try {
        const res = await fetch(url.toString());
        await this.quota.recordSpend(100, 'search.list');

        if (!res.ok) {
          const text = await res.text().catch(() => '');
          const isQuotaErr = res.status === 403 && text.toLowerCase().includes('quota');
          this.logger.warn(`YouTube search.list error (${res.status}): ${text.slice(0, 240)}`);
          return {
            query,
            items: [],
            nextPageToken: null,
            prevPageToken: null,
            totalResults: 0,
            regionCode,
            language,
            fetchedAt: new Date().toISOString(),
            cached: false,
            apiConfigured: true,
            quotaExceeded: isQuotaErr,
            warning: isQuotaErr
              ? 'YouTube Data API daily quota exceeded.'
              : `YouTube API returned HTTP ${res.status}.`,
          };
        }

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

        const payload: YouTubeSearchResponse = {
          query,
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
        };

        await this.cache.set(cacheKey, payload, cacheTtlSec);
        return payload;
      } catch (err) {
        this.logger.error(`YouTube search network error: ${(err as Error).message}`);
        return {
          query,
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
          warning: 'Unable to reach YouTube Data API right now.',
        };
      }
    });
  }

  /**
   * Fetch official YouTube Most Popular Music videos for a region (costs ONLY 1 quota unit!).
   * Falls back transparently to region-aware search if YouTube has no chart for that country.
   */
  async getMostPopularMusic(params: {
    regionCode?: string;
    maxResults?: number;
    pageToken?: string;
    fallbackQuery?: string;
    fallbackLanguage?: string;
    categoryHint?: string;
  }): Promise<{
    items: YouTubeMusicItem[];
    nextPageToken: string | null;
    updatedAt: string;
    sourceType: 'youtube_most_popular' | 'youtube_regional_discovery';
    regionCode: string;
    cached: boolean;
    apiConfigured: boolean;
    quotaExceeded: boolean;
    warning?: string;
  }> {
    const regionCode = (params.regionCode || 'US').toUpperCase().slice(0, 2);
    const maxResults = Math.min(25, Math.max(5, params.maxResults || 20));
    const cacheKey = `yt:popular:${regionCode}:${maxResults}:${params.pageToken || 'p1'}`;

    const cached = await this.cache.get<{
      items: YouTubeMusicItem[];
      nextPageToken: string | null;
      updatedAt: string;
      sourceType: 'youtube_most_popular' | 'youtube_regional_discovery';
      regionCode: string;
      cached: boolean;
      apiConfigured: boolean;
      quotaExceeded: boolean;
      warning?: string;
    }>(cacheKey);
    if (cached) {
      await this.quota.recordCacheHit();
      return { ...cached, cached: true };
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
        warning:
          'YouTube Data API v3 key is not configured. Add YOUTUBE_API_KEY in apps/api/.env to load live YouTube music charts.',
      };
    }

    const canSpend = await this.quota.canSpend(1, true);
    if (!canSpend) {
      return {
        items: [],
        nextPageToken: null,
        updatedAt: new Date().toISOString(),
        sourceType: 'youtube_most_popular',
        regionCode,
        cached: false,
        apiConfigured: true,
        quotaExceeded: true,
        warning: 'YouTube Data API daily quota reached.',
      };
    }

    return this.coalesce(cacheKey, async () => {
      const url = new URL(`${YT_API_BASE}/videos`);
      url.searchParams.set('part', 'snippet,contentDetails,status');
      url.searchParams.set('chart', 'mostPopular');
      url.searchParams.set('videoCategoryId', '10');
      url.searchParams.set('regionCode', regionCode);
      url.searchParams.set('maxResults', String(maxResults));
      if (params.pageToken) url.searchParams.set('pageToken', params.pageToken);
      url.searchParams.set('key', this.getApiKey());

      try {
        const res = await fetch(url.toString());
        await this.quota.recordSpend(1, 'videos.list(mostPopular)');

        if (res.ok) {
          const json = (await res.json()) as {
            items?: RawYtVideoItem[];
            nextPageToken?: string;
          };
          const items = (json.items || [])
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

          if (items.length > 0) {
            const payload = {
              items,
              nextPageToken: json.nextPageToken || null,
              updatedAt: new Date().toISOString(),
              sourceType: 'youtube_most_popular' as const,
              regionCode,
              cached: false,
              apiConfigured: true,
              quotaExceeded: false,
            };
            await this.cache.set(cacheKey, payload, 60 * 60); // 1h TTL
            return payload;
          }
        }

        // Fallback when YouTube mostPopular chart is not published for a smaller country (e.g., KG/UZ)
        if (params.fallbackQuery) {
          const fallback = await this.searchMusic({
            query: params.fallbackQuery,
            regionCode,
            relevanceLanguage: params.fallbackLanguage,
            maxResults,
            pageToken: params.pageToken,
            categoryHint: params.categoryHint,
            cacheTtlSec: 60 * 60,
          });
          const payload = {
            items: fallback.items,
            nextPageToken: fallback.nextPageToken,
            updatedAt: fallback.fetchedAt,
            sourceType: 'youtube_regional_discovery' as const,
            regionCode,
            cached: fallback.cached,
            apiConfigured: fallback.apiConfigured,
            quotaExceeded: fallback.quotaExceeded,
            warning: fallback.warning,
          };
          if (payload.items.length > 0) {
            await this.cache.set(cacheKey, payload, 60 * 60);
          }
          return payload;
        }

        return {
          items: [],
          nextPageToken: null,
          updatedAt: new Date().toISOString(),
          sourceType: 'youtube_most_popular' as const,
          regionCode,
          cached: false,
          apiConfigured: true,
          quotaExceeded: false,
          warning: `YouTube Most Popular chart is not available for region ${regionCode}.`,
        };
      } catch (err) {
        this.logger.warn(`YouTube mostPopular error (${regionCode}): ${(err as Error).message}`);
        return {
          items: [],
          nextPageToken: null,
          updatedAt: new Date().toISOString(),
          sourceType: 'youtube_most_popular' as const,
          regionCode,
          cached: false,
          apiConfigured: true,
          quotaExceeded: false,
          warning: 'Unable to reach YouTube Data API.',
        };
      }
    });
  }

  /**
   * Fetch channel summary (1 quota unit) with 6h transient cache.
   */
  async getChannelSummary(channelId: string): Promise<YouTubeArtistSummary | null> {
    if (!channelId) return null;
    const cacheKey = `yt:channel:${channelId}`;
    const cached = await this.cache.get<YouTubeArtistSummary>(cacheKey);
    if (cached) {
      await this.quota.recordCacheHit();
      return cached;
    }

    if (!this.isConfigured() || !(await this.quota.canSpend(1, true))) {
      return null;
    }

    return this.coalesce(cacheKey, async () => {
      const url = new URL(`${YT_API_BASE}/channels`);
      url.searchParams.set('part', 'snippet');
      url.searchParams.set('id', channelId);
      url.searchParams.set('key', this.getApiKey());

      try {
        const res = await fetch(url.toString());
        await this.quota.recordSpend(1, 'channels.list');
        if (!res.ok) return null;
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
        await this.cache.set(cacheKey, summary, 6 * 60 * 60);
        return summary;
      } catch {
        return null;
      }
    });
  }

  /**
   * Search playlists/albums matching a query (optional, only when user explicitly filters for albums).
   */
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
    if (!params.query.trim() || !this.isConfigured() || !(await this.quota.canSpend(100))) {
      return [];
    }
    const maxResults = Math.min(10, params.maxResults || 6);
    const cacheKey = `yt:albums:${encodeURIComponent(params.query.toLowerCase())}:${params.regionCode || 'ANY'}`;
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
    >(cacheKey);
    if (cached) {
      await this.quota.recordCacheHit();
      return cached;
    }

    return this.coalesce(cacheKey, async () => {
      const url = new URL(`${YT_API_BASE}/search`);
      url.searchParams.set('part', 'snippet');
      url.searchParams.set('type', 'playlist');
      url.searchParams.set('q', `${params.query} full album`);
      url.searchParams.set('maxResults', String(maxResults));
      if (params.regionCode) url.searchParams.set('regionCode', params.regionCode);
      url.searchParams.set('key', this.getApiKey());

      try {
        const res = await fetch(url.toString());
        await this.quota.recordSpend(100, 'search.list(playlist)');
        if (!res.ok) return [];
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

        await this.cache.set(cacheKey, albums, 30 * 60);
        return albums;
      } catch {
        return [];
      }
    });
  }
}
