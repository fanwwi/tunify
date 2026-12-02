import { Injectable, NotFoundException } from '@nestjs/common';
import { YouTubeService } from '../youtube/youtube.service';
import { CacheService } from '../../cache/cache.service';
import {
  DISCOVERY_CATEGORIES,
  DISCOVERY_GROUPS,
  DiscoveryCategory,
  POPULAR_CHARTS,
  findDiscoveryCategory,
} from './discovery-categories';
import { YouTubeArtistSummary, YouTubeMusicItem } from '../youtube/youtube.types';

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
   * Uses low-cost mostPopular (1 unit) where supported, or transient-cached search (45m TTL).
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

      return {
        category,
        items: popular.items.map((item) => ({
          ...item,
          genre: item.genre || category.genre,
          category: category.slug,
        })),
        nextPageToken: popular.nextPageToken,
        updatedAt: popular.updatedAt,
        sourceType: popular.sourceType,
        cached: popular.cached,
        apiConfigured: popular.apiConfigured,
        quotaExceeded: popular.quotaExceeded,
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
      cacheTtlSec: 45 * 60, // 45 min transient cache
    });

    return {
      category,
      items: search.items,
      nextPageToken: search.nextPageToken,
      updatedAt: search.fetchedAt,
      sourceType: 'youtube_discovery_search' as const,
      cached: search.cached,
      apiConfigured: search.apiConfigured,
      quotaExceeded: search.quotaExceeded,
      warning: search.warning,
    };
  }

  /**
   * Popular & Trending endpoint supporting Worldwide, Trending Today, KG, KZ, UZ, RU, US, KR, and By Genre.
   * Never fabricates views, rankings, or chart positions. Always includes real updatedAt.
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
          apiConfigured: res.apiConfigured,
          quotaExceeded: res.quotaExceeded,
          warning: res.warning,
        };
      }
      const res = await this.youtube.searchMusic({
        query: `${params.genre} popular music official video`,
        maxResults: limit,
        pageToken: params.pageToken,
        genreHint: params.genre,
        cacheTtlSec: 60 * 60,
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
        apiConfigured: res.apiConfigured,
        quotaExceeded: res.quotaExceeded,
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
      apiConfigured: popular.apiConfigured,
      quotaExceeded: popular.quotaExceeded,
      warning: popular.warning,
    };
  }

  /**
   * Quota-efficient Home Discovery Feed:
   * Uses ultra-cheap videos.list(mostPopular) (1 unit each) + cached regional categories
   * so opening the home page NEVER triggers dozens of expensive searches!
   */
  async getHomeFeed() {
    const cacheKey = 'discovery:home:v5';
    const cached = await this.cache.get<Record<string, unknown>>(cacheKey);
    if (cached) {
      return { ...cached, cached: true };
    }

    const apiConfigured = this.youtube.isConfigured();
    const quota = await this.youtube.getQuotaStatus();

    // Only execute lightweight queries when API key is configured
    const [globalTrending, kazakhPopular, kyrgyzMusic, centralAsia, newReleases] =
      apiConfigured
        ? await Promise.all([
            this.youtube.getMostPopularMusic({
              regionCode: 'US',
              maxResults: 12,
              categoryHint: 'global-trending',
            }),
            this.youtube.getMostPopularMusic({
              regionCode: 'KZ',
              maxResults: 10,
              fallbackQuery: 'қазақша хит әндер клип kazakh pop',
              fallbackLanguage: 'kk',
              categoryHint: 'kazakh-pop',
            }),
            this.fetchCategory(findDiscoveryCategory('popular-kyrgyz-songs')!, undefined, 10),
            this.fetchCategory(findDiscoveryCategory('central-asian-trending')!, undefined, 10),
            this.youtube.getMostPopularMusic({
              regionCode: 'GB',
              maxResults: 10,
              categoryHint: 'new-releases',
            }),
          ])
        : [null, null, null, null, null];

    // Extract unique Popular Artists from the loaded music items (0 extra quota!)
    const allItems: YouTubeMusicItem[] = [
      ...(globalTrending?.items || []),
      ...(kyrgyzMusic?.items || []),
      ...(kazakhPopular?.items || []),
      ...(centralAsia?.items || []),
    ];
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

    const payload = {
      apiConfigured,
      quota,
      updatedAt: new Date().toISOString(),
      warning: !apiConfigured
        ? 'YouTube Data API v3 is not configured yet. Add YOUTUBE_API_KEY to apps/api/.env to populate live global & regional music.'
        : globalTrending?.warning || kyrgyzMusic?.warning || undefined,
      sections: {
        globalTrending: globalTrending?.items || [],
        kyrgyzMusic: kyrgyzMusic?.items || [],
        kazakhMusic: kazakhPopular?.items || [],
        centralAsianDiscoveries: centralAsia?.items || [],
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
      await this.cache.set(cacheKey, payload, 30 * 60); // 30m transient cache
    }

    return { ...payload, cached: false };
  }
}
