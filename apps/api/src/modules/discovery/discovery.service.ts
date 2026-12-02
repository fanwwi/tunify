import { Injectable, NotFoundException } from '@nestjs/common';
import {
  DISCOVERY_CATEGORY_TTL_SEC,
  POPULAR_CACHE_TTL_SEC,
  YouTubeService,
} from '../youtube/youtube.service';
import { CacheService } from '../../cache/cache.service';
import { CACHE_PREFIX, CACHE_TTL } from '../../cache/cache.constants';
import {
  DISCOVERY_CATEGORIES,
  DISCOVERY_GROUPS,
  DiscoveryCategory,
  POPULAR_CHARTS,
  findDiscoveryCategory,
} from './discovery-categories';
import { YouTubeArtistSummary, YouTubeErrorCode, YouTubeMusicItem } from '../youtube/youtube.types';

const HOME_FEED_TTL_SEC = CACHE_TTL.DISCOVERY_HOME; // 6 hours (within 6-12h policy)

@Injectable()
export class DiscoveryService {
  constructor(
    private readonly youtube: YouTubeService,
    private readonly cache: CacheService,
  ) {}

  getCategoryDirectory() {
    return {
      groups: DISCOVERY_GROUPS.map((g) => ({
        ...g,
        categories: DISCOVERY_CATEGORIES.filter((c) => c.group === g.id),
      })),
      popularCharts: POPULAR_CHARTS,
      apiConfigured: this.youtube.isConfigured(),
    };
  }

  /**
   * Lazily fetch a single discovery category on demand.
   * Cached for 8 hours so switching pages or revisiting categories costs 0 YouTube quota.
   */
  async getCategoryItems(slug: string, pageToken?: string, limit = 16) {
    const category = findDiscoveryCategory(slug);
    if (!category) {
      throw new NotFoundException(`Discovery category "${slug}" not found`);
    }
    return this.fetchCategory(category, pageToken, limit);
  }

  async fetchCategory(category: DiscoveryCategory, pageToken?: string, limit = 16) {
    const maxResults = Math.min(25, Math.max(6, limit));

    if (category.useMostPopular && !pageToken) {
      const popular = await this.youtube.getMostPopularMusic({
        regionCode: category.popularRegionCode || category.regionCode || 'US',
        maxResults,
        fallbackQuery: category.query,
        fallbackLanguage: category.language,
        categoryHint: category.slug,
      });

      const items = popular.items.map((item) => ({
        ...item,
        genre: item.genre || category.genre,
        category: category.slug,
      }));

      return {
        category,
        items,
        nextPageToken: popular.nextPageToken,
        updatedAt: popular.updatedAt,
        sourceType: popular.sourceType,
        cached: popular.cached,
        staleFallback: popular.staleFallback,
        apiConfigured: popular.apiConfigured,
        quotaExceeded: popular.quotaExceeded,
        errorCode: popular.errorCode,
        warning: popular.warning,
      };
    }

    const search = await this.youtube.searchMusic({
      query: category.query,
      regionCode: category.regionCode,
      relevanceLanguage: category.language,
      maxResults,
      pageToken,
      order: category.order || 'relevance',
      genreHint: category.genre,
      categoryHint: category.slug,
      cacheTtlSec: DISCOVERY_CATEGORY_TTL_SEC, // 8 hours (6-12h policy)
      cacheNamespace: 'discovery',
    });

    return {
      category,
      items: search.items,
      nextPageToken: search.nextPageToken,
      updatedAt: search.fetchedAt,
      sourceType: 'youtube_discovery_search' as const,
      cached: search.cached,
      staleFallback: search.staleFallback,
      apiConfigured: search.apiConfigured,
      quotaExceeded: search.quotaExceeded,
      errorCode: search.errorCode,
      warning: search.warning,
    };
  }

  /**
   * Popular & Trending endpoint cached for 8 hours per region/genre.
   * Uses 1-unit videos.list(mostPopular) first; never fabricates views or rankings.
   */
  async getPopular(params: { chart?: string; genre?: string; pageToken?: string; limit?: number }) {
    const limit = Math.min(25, Math.max(8, params.limit || 20));

    if (params.genre) {
      const cat =
        findDiscoveryCategory(params.genre.toLowerCase()) ||
        DISCOVERY_CATEGORIES.find(
          (c) => c.genre.toLowerCase() === params.genre!.toLowerCase(),
        );
      if (cat) {
        const res = await this.fetchCategory(cat, params.pageToken, limit);
        return {
          id: `genre:${cat.slug}`,
          title: `Popular in ${cat.title}`,
          regionCode: cat.regionCode || 'GLOBAL',
          items: res.items,
          nextPageToken: res.nextPageToken,
          updatedAt: res.updatedAt,
          sourceType: res.sourceType,
          cached: res.cached,
          staleFallback: res.staleFallback,
          apiConfigured: res.apiConfigured,
          quotaExceeded: res.quotaExceeded,
          errorCode: res.errorCode,
          warning: res.warning,
        };
      }
      const res = await this.youtube.searchMusic({
        query: `${params.genre} popular music official video`,
        maxResults: limit,
        pageToken: params.pageToken,
        genreHint: params.genre,
        cacheTtlSec: POPULAR_CACHE_TTL_SEC, // 8 hours
      });
      return {
        id: `genre:${params.genre}`,
        title: `Popular in ${params.genre}`,
        regionCode: 'GLOBAL',
        items: res.items,
        nextPageToken: res.nextPageToken,
        updatedAt: res.fetchedAt,
        sourceType: 'youtube_regional_discovery' as const,
        cached: res.cached,
        staleFallback: res.staleFallback,
        apiConfigured: res.apiConfigured,
        quotaExceeded: res.quotaExceeded,
        errorCode: res.errorCode,
        warning: res.warning,
      };
    }

    const chartDef =
      POPULAR_CHARTS.find((c) => c.id === (params.chart || 'worldwide')) ||
      POPULAR_CHARTS[0];

    const popular = await this.youtube.getMostPopularMusic({
      regionCode: chartDef.regionCode,
      maxResults: limit,
      pageToken: params.pageToken,
      fallbackQuery: chartDef.fallbackQuery,
      fallbackLanguage: chartDef.language,
      categoryHint: `popular-${chartDef.id}`,
    });

    return {
      id: chartDef.id,
      title: chartDef.title,
      regionCode: chartDef.regionCode,
      items: popular.items,
      nextPageToken: popular.nextPageToken,
      updatedAt: popular.updatedAt,
      sourceType: popular.sourceType,
      cached: popular.cached,
      staleFallback: popular.staleFallback,
      apiConfigured: popular.apiConfigured,
      quotaExceeded: popular.quotaExceeded,
      errorCode: popular.errorCode,
      warning: popular.warning,
    };
  }

  /**
   * Ultra-Quota-Efficient Home Discovery Feed:
   * - Cached for 6 hours across ALL users.
   * - Relies primarily on 1-unit videos.list(mostPopular) calls (US, KZ, GB, TR = 4 units total!)
   * - At most ONE 8h-cached regional search for Kyrgyz Music (0 units on all subsequent opens for 8 hours).
   * - Never loads all 48 categories on page open.
   */
  async getHomeFeed() {
    const cacheKey = `${CACHE_PREFIX.DISCOVERY}home:v5_1`;
    const staleKey = `${CACHE_PREFIX.STALE}discovery:home:v5_1`;
    const cached = await this.cache.get<Record<string, unknown>>(cacheKey, {
      namespace: 'discovery',
      apiCallsSavedOnHit: 5,
    });
    if (cached) {
      return { ...cached, cached: true };
    }

    const apiConfigured = this.youtube.isConfigured();
    const quota = await this.youtube.getQuotaStatus();

    const [globalTrending, kazakhPopular, turkishPopular, newReleases, kyrgyzMusic] =
      apiConfigured
        ? await Promise.all([
            this.youtube.getMostPopularMusic({
              regionCode: 'US',
              maxResults: 12,
              categoryHint: 'global-trending',
              allowSearchFallback: false,
            }),
            this.youtube.getMostPopularMusic({
              regionCode: 'KZ',
              maxResults: 12,
              categoryHint: 'kazakh-pop',
              allowSearchFallback: false,
            }),
            this.youtube.getMostPopularMusic({
              regionCode: 'TR',
              maxResults: 10,
              categoryHint: 'turkish-music',
              allowSearchFallback: false,
            }),
            this.youtube.getMostPopularMusic({
              regionCode: 'GB',
              maxResults: 10,
              categoryHint: 'new-releases',
              allowSearchFallback: false,
            }),
            // Single 8h-cached Kyrgyz category fetch (0 units if already cached or quota limit reached)
            this.fetchCategory(findDiscoveryCategory('popular-kyrgyz-songs')!, undefined, 10),
          ])
        : [null, null, null, null, null];

    // Compose Central Asian Discoveries cleanly from cached regional charts (0 extra search.list calls!)
    const centralAsianItems: YouTubeMusicItem[] = [];
    const seenCA = new Set<string>();
    const caSources = [
      ...(kyrgyzMusic?.items || []).slice(0, 4),
      ...(kazakhPopular?.items || []).slice(0, 4),
      ...(turkishPopular?.items || []).slice(0, 4),
    ];
    for (const item of caSources) {
      if (!seenCA.has(item.videoId)) {
        seenCA.add(item.videoId);
        centralAsianItems.push(item);
      }
    }

    const allItems: YouTubeMusicItem[] = [
      ...(globalTrending?.items || []),
      ...(kyrgyzMusic?.items || []),
      ...(kazakhPopular?.items || []),
      ...centralAsianItems,
      ...(newReleases?.items || []),
    ];

    // If quota is exhausted and live fetch returned nothing, return 24h stale home snapshot if available!
    const quotaHit =
      quota.quotaExhaustedToday ||
      Boolean(globalTrending?.quotaExceeded) ||
      Boolean(kyrgyzMusic?.quotaExceeded);

    if (allItems.length === 0 && quotaHit) {
      const stale = await this.cache.get<Record<string, unknown>>(staleKey);
      if (stale) {
        return {
          ...stale,
          cached: true,
          staleFallback: true,
          quotaExceeded: true,
          errorCode: 'QUOTA_EXCEEDED' as YouTubeErrorCode,
          warning:
            'YouTube API daily quota reached (QUOTA_EXCEEDED). Displaying cached music discovery.',
        };
      }
    }

    const artistMap = new Map<string, YouTubeArtistSummary>();
    for (const item of allItems) {
      if (item.channelId && !artistMap.has(item.channelId)) {
        artistMap.set(item.channelId, {
          channelId: item.channelId,
          name: item.artist,
          thumbnailUrl: item.thumbnailUrl,
          country: item.countryCode || null,
          youtubeChannelUrl: `https://www.youtube.com/channel/${item.channelId}`,
        });
      }
      if (artistMap.size >= 12) break;
    }

    const errorCode: YouTubeErrorCode = !apiConfigured
      ? 'API_NOT_CONFIGURED'
      : quotaHit
        ? 'QUOTA_EXCEEDED'
        : null;

    const payload = {
      apiConfigured,
      quotaExceeded: quotaHit,
      errorCode,
      quota,
      updatedAt: new Date().toISOString(),
      warning: !apiConfigured
        ? 'YouTube Data API v3 is not configured yet. Add YOUTUBE_API_KEY to apps/api/.env.'
        : quotaHit
          ? 'YouTube API daily quota limit reached (QUOTA_EXCEEDED). Showing cached discovery results.'
          : globalTrending?.warning || kyrgyzMusic?.warning || undefined,
      sections: {
        globalTrending: globalTrending?.items || [],
        kyrgyzMusic: kyrgyzMusic?.items || [],
        kazakhMusic: kazakhPopular?.items || [],
        centralAsianDiscoveries: centralAsianItems,
        newReleases: newReleases?.items || [],
        popularArtists: Array.from(artistMap.values()),
      },
      groups: DISCOVERY_GROUPS,
      featuredCategories: [
        'global-hits',
        'kyrgyz-pop',
        'kyrgyz-rap',
        'kyrgyz-traditional',
        'kazakh-pop',
        'kazakh-indie',
        'uzbek-music',
        'turkish-music',
        'k-pop',
        'lo-fi',
        'hip-hop',
        'indie',
      ]
        .map((s) => findDiscoveryCategory(s))
        .filter(Boolean),
    };

    if (apiConfigured && allItems.length > 0) {
      await this.cache.set(cacheKey, payload, HOME_FEED_TTL_SEC, 'discovery');
      await this.cache.set(staleKey, payload, CACHE_TTL.STALE_FALLBACK, 'discovery');
    }

    return { ...payload, cached: false };
  }
}
