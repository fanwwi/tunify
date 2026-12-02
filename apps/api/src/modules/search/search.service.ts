import { Injectable } from '@nestjs/common';
import { VideoContentType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CacheService } from '../../cache/cache.service';
import { CacheInvalidatorService } from '../../cache/cache-invalidator.service';
import { CACHE_TTL, UserCacheKeys } from '../../cache/cache.constants';
import { YouTubeService } from '../youtube/youtube.service';
import { DISCOVERY_CATEGORIES } from '../discovery/discovery-categories';
import { YouTubeArtistSummary, YouTubeMusicItem } from '../youtube/youtube.types';

const DEFAULT_POPULAR_SEARCHES = [
  'Kyrgyz Pop',
  'Mirbek Atabekov',
  'Kazakh Pop',
  'Ulukmanapo',
  'Sadraddin',
  'Global Hits',
  'Lo-fi Beats',
  'K-pop Official MV',
  'Turkish Pop',
  'Indie Acoustic',
];

@Injectable()
export class SearchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly youtube: YouTubeService,
    private readonly cache: CacheService,
    private readonly invalidator: CacheInvalidatorService,
  ) {}

  async search(params: {
    q: string;
    userId?: string;
    type?: 'all' | 'songs' | 'artists' | 'albums' | 'videos' | 'genres';
    regionCode?: string;
    language?: string;
    contentType?: VideoContentType;
    order?: 'relevance' | 'date' | 'viewCount';
    pageToken?: string;
    limit?: number;
  }) {
    const query = (params.q || '').trim();
    const type = params.type || 'all';
    const limit = Math.min(25, Math.max(6, params.limit || 18));

    // Match local discovery genres/categories (0 YouTube quota!)
    const qLower = query.toLowerCase();
    const matchedGenres = DISCOVERY_CATEGORIES.filter(
      (c) =>
        !qLower ||
        c.title.toLowerCase().includes(qLower) ||
        c.genre.toLowerCase().includes(qLower) ||
        c.subtitle.toLowerCase().includes(qLower) ||
        c.groupTitle.toLowerCase().includes(qLower),
    ).slice(0, 10);

    if (query.length < 2) {
      return {
        query,
        songs: [] as YouTubeMusicItem[],
        artists: [] as YouTubeArtistSummary[],
        albums: [],
        musicVideos: [] as YouTubeMusicItem[],
        genres: matchedGenres,
        relatedResults: [] as YouTubeMusicItem[],
        pagination: { nextPageToken: null, prevPageToken: null, totalResults: 0 },
        fetchedAt: new Date().toISOString(),
        cached: false,
        staleFallback: false,
        apiConfigured: this.youtube.isConfigured(),
        quotaExceeded: false,
        errorCode: null,
      };
    }

    // Refine YouTube search query according to selected filter without burning extra calls
    let effectiveQuery = query;
    if (params.contentType === VideoContentType.LIVE_PERFORMANCE && !qLower.includes('live')) {
      effectiveQuery = `${query} live performance`;
    } else if (params.contentType === VideoContentType.LYRIC_VIDEO && !qLower.includes('lyric')) {
      effectiveQuery = `${query} lyrics`;
    } else if (params.contentType === VideoContentType.REMIX && !qLower.includes('remix')) {
      effectiveQuery = `${query} remix`;
    } else if (params.contentType === VideoContentType.COVER && !qLower.includes('cover')) {
      effectiveQuery = `${query} cover`;
    } else if (
      params.contentType === VideoContentType.OFFICIAL_MUSIC_VIDEO &&
      !qLower.includes('official')
    ) {
      effectiveQuery = `${query} official music video`;
    } else if (
      params.contentType === VideoContentType.OFFICIAL_AUDIO &&
      !qLower.includes('audio')
    ) {
      effectiveQuery = `${query} official audio`;
    }

    const ytRes = await this.youtube.searchMusic({
      query: effectiveQuery,
      regionCode: params.regionCode,
      relevanceLanguage: params.language,
      maxResults: limit,
      pageToken: params.pageToken,
      order: params.order || 'relevance',
      contentTypeFilter: params.contentType,
      allowLongLive: params.contentType === VideoContentType.LIVE_PERFORMANCE,
    });

    // Only call playlist search when user specifically requests 'albums' tab (quota protection!)
    const albums =
      type === 'albums'
        ? await this.youtube.searchAlbumPlaylists({
            query,
            regionCode: params.regionCode,
            maxResults: 8,
          })
        : [];

    // Extract unique artists/channels from the YouTube results (0 extra quota!)
    const artistMap = new Map<string, YouTubeArtistSummary>();
    for (const item of ytRes.items) {
      if (item.channelId && !artistMap.has(item.channelId)) {
        artistMap.set(item.channelId, {
          channelId: item.channelId,
          name: item.artist,
          thumbnailUrl: item.thumbnailUrl,
          country: item.countryCode || null,
          sampleVideoCount: 1,
          youtubeChannelUrl: `https://www.youtube.com/channel/${item.channelId}`,
        });
      } else if (item.channelId) {
        const existing = artistMap.get(item.channelId)!;
        existing.sampleVideoCount = (existing.sampleVideoCount || 1) + 1;
      }
    }

    const musicVideos = ytRes.items.filter(
      (i) =>
        i.contentType === VideoContentType.OFFICIAL_MUSIC_VIDEO ||
        i.contentType === VideoContentType.LIVE_PERFORMANCE ||
        i.contentType === VideoContentType.OTHER,
    );
    const songs = ytRes.items;
    const relatedResults = ytRes.items.slice(Math.min(6, ytRes.items.length));

    // Persist user search history (non-blocking)
    if (!params.pageToken && query.length >= 2) {
      this.prisma.searchHistory
        .create({
          data: {
            userId: params.userId ?? null,
            query: query.slice(0, 160),
            regionCode: params.regionCode?.toUpperCase().slice(0, 2) ?? null,
            language: params.language?.toLowerCase().slice(0, 2) ?? null,
            category: params.contentType ?? type,
            results: ytRes.items.length,
          },
        })
        .then(() => {
          if (params.userId) {
            return this.invalidator.onSearchHistoryChanged(params.userId);
          }
        })
        .catch(() => {});
    }

    return {
      query,
      songs,
      artists: Array.from(artistMap.values()).slice(0, 10),
      albums,
      musicVideos,
      genres: matchedGenres,
      relatedResults,
      pagination: {
        nextPageToken: ytRes.nextPageToken,
        prevPageToken: ytRes.prevPageToken,
        totalResults: ytRes.totalResults,
      },
      fetchedAt: ytRes.fetchedAt,
      cached: ytRes.cached,
      staleFallback: ytRes.staleFallback || false,
      apiConfigured: ytRes.apiConfigured,
      quotaExceeded: ytRes.quotaExceeded,
      errorCode: ytRes.errorCode,
      warning: ytRes.warning,
    };
  }

  /**
   * Zero-quota instant autocomplete suggestions from user's recent searches,
   * TUNIFY popular searches, and discovery categories.
   */
  async getSuggestions(q: string, userId?: string) {
    const clean = (q || '').trim().toLowerCase();
    const suggestions = new Set<string>();

    if (userId) {
      const recent = await this.prisma.searchHistory.findMany({
        where: {
          userId,
          ...(clean ? { query: { contains: clean, mode: 'insensitive' } } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: 6,
        select: { query: true },
      });
      recent.forEach((r) => suggestions.add(r.query));
    }

    for (const cat of DISCOVERY_CATEGORIES) {
      if (!clean || cat.title.toLowerCase().includes(clean) || cat.genre.toLowerCase().includes(clean)) {
        suggestions.add(cat.title);
      }
      if (suggestions.size >= 10) break;
    }

    for (const term of DEFAULT_POPULAR_SEARCHES) {
      if (!clean || term.toLowerCase().includes(clean)) {
        suggestions.add(term);
      }
      if (suggestions.size >= 12) break;
    }

    return {
      query: q,
      suggestions: Array.from(suggestions).slice(0, 10),
    };
  }

  async getRecentSearches(userId: string) {
    const { value } = await this.cache.getOrSet({
      key: UserCacheKeys.searchHistory(userId),
      namespace: 'user',
      ttlSeconds: CACHE_TTL.USER_SEARCH_HISTORY,
      loader: async () => {
        const rows = await this.prisma.searchHistory.findMany({
          where: { userId },
          orderBy: { createdAt: 'desc' },
          take: 30,
          select: { id: true, query: true, regionCode: true, language: true, createdAt: true },
        });

        const seen = new Set<string>();
        const unique = [];
        for (const row of rows) {
          const key = row.query.toLowerCase();
          if (!seen.has(key)) {
            seen.add(key);
            unique.push(row);
          }
          if (unique.length >= 12) break;
        }
        return { items: unique };
      },
    });
    return value;
  }

  async clearRecentSearches(userId: string) {
    await this.prisma.searchHistory.deleteMany({ where: { userId } });
    await this.invalidator.onSearchHistoryChanged(userId);
    return { cleared: true };
  }

  async getPopularSearches() {
    const grouped = await this.prisma.searchHistory.groupBy({
      by: ['query'],
      _count: { query: true },
      orderBy: { _count: { query: 'desc' } },
      take: 10,
    });

    const combined = new Set<string>(grouped.map((g) => g.query));
    for (const term of DEFAULT_POPULAR_SEARCHES) {
      combined.add(term);
      if (combined.size >= 12) break;
    }

    return { items: Array.from(combined) };
  }
}
