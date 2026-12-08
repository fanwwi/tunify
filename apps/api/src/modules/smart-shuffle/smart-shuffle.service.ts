import { Injectable } from '@nestjs/common';
import { RecommendationFeedbackAction, VideoContentType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CacheService } from '../../cache/cache.service';
import {
  CACHE_PREFIX,
  CACHE_TTL,
  SMART_SHUFFLE_ALGO_VERSION,
} from '../../cache/cache.constants';
import {
  DISCOVERY_CATEGORY_TTL_SEC,
  POPULAR_CACHE_TTL_SEC,
  YouTubeService,
} from '../youtube/youtube.service';
import { DiscoveryService } from '../discovery/discovery.service';
import { findDiscoveryCategory } from '../discovery/discovery-categories';
import { computeMusicQualityScore } from '../youtube/youtube-classifier.util';
import { TasteService, ArtistAffinityEntry } from '../taste/taste.service';
import { YouTubeErrorCode, YouTubeMusicItem } from '../youtube/youtube.types';

export type SmartShuffleMode =
  | 'my_taste'
  | 'discover'
  | 'global_hits'
  | 'regional_mix'
  | 'kyrgyz_mix'
  | 'kazakh_mix'
  | 'genre_mix'
  | 'favorites_mix';

export const SMART_SHUFFLE_MODES: Array<{
  id: SmartShuffleMode;
  title: string;
  description: string;
  badge: string;
}> = [
  {
    id: 'my_taste',
    title: 'My Taste',
    description: 'Personalized mix shaped by your favorites, replays, genres, and regions',
    badge: 'Personalized',
  },
  {
    id: 'discover',
    title: 'Discover',
    description: 'Fresh songs and new artists adjacent to your listening profile',
    badge: 'New Finds',
  },
  {
    id: 'global_hits',
    title: 'Global Hits',
    description: 'Worldwide popular tracks interleaved with your preferred genres',
    badge: 'Worldwide',
  },
  {
    id: 'regional_mix',
    title: 'Regional Mix',
    description: 'Central Asian blend across Kyrgyz, Kazakh, Uzbek, Tajik & Turkish scenes',
    badge: 'Central Asia',
  },
  {
    id: 'kyrgyz_mix',
    title: 'Kyrgyz Mix',
    description: 'Kyrgyz pop, rap, hip-hop, folk, and fresh releases from Kyrgyzstan',
    badge: 'Kyrgyzstan',
  },
  {
    id: 'kazakh_mix',
    title: 'Kazakh Mix',
    description: 'Kazakh pop, rap, indie, and new hits from Kazakhstan',
    badge: 'Kazakhstan',
  },
  {
    id: 'genre_mix',
    title: 'Genre Mix',
    description: 'Deep dive into any genre you choose with smart artist diversity',
    badge: 'By Genre',
  },
  {
    id: 'favorites_mix',
    title: 'Favorites Mix',
    description: 'Your saved favorites seamlessly woven with closely related songs',
    badge: 'Favorites+',
  },
];

@Injectable()
export class SmartShuffleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly youtube: YouTubeService,
    private readonly discovery: DiscoveryService,
    private readonly taste: TasteService,
  ) {}

  getModes() {
    return {
      modes: SMART_SHUFFLE_MODES,
      apiConfigured: this.youtube.isConfigured(),
    };
  }

  /**
   * Quota-Optimized Smart Shuffle Engine:
   * - Builds queues primarily from ALREADY CACHED Discovery/Popular candidates + user Favorites/Playlists/History!
   * - NEVER calls search.list for each next track or on every queue extension.
   * - Uses 1-unit videos.list(mostPopular) (cached 8h) to warm thin pools instead of 100-unit search.list.
   * - Only falls back to at most ONE 8h-cached category search if a specific niche/genre pool is empty.
   */
  async generateQueue(params: {
    userId?: string;
    mode: SmartShuffleMode;
    genre?: string;
    limit?: number;
    excludeVideoIds?: string[];
    isNextExtension?: boolean;
    excludeSaved?: boolean;
    allowArtistEnrichment?: boolean;
  }) {
    const mode = SMART_SHUFFLE_MODES.some((m) => m.id === params.mode)
      ? params.mode
      : 'my_taste';
    const limit = Math.min(30, Math.max(8, params.limit || 20));
    const excludeSet = new Set(params.excludeVideoIds || []);
    const normalizedGenre = (params.genre || 'any').trim().toLowerCase();
    const excludeSaved = params.excludeSaved ?? mode === 'discover';

    // Personal Smart Shuffle Queue Cache (keyed by userId, mode, genre, algoVersion; TTL 20 min)
    // Used when generating a fresh queue (non-extension)
    const queueCacheKey = `${CACHE_PREFIX.RECOMMENDATIONS}smart:${params.userId || 'anon'}:${mode}:${normalizedGenre}:${limit}:${excludeSaved ? 'unsaved' : 'mixed'}:${SMART_SHUFFLE_ALGO_VERSION}`;
    if (!params.isNextExtension && excludeSet.size === 0) {
      const cachedQueue = await this.cache.get<Record<string, unknown>>(queueCacheKey, {
        namespace: 'smartShuffle',
        apiCallsSavedOnHit: 1,
      });
      if (cachedQueue) {
        return { ...cachedQueue, cached: true } as never;
      }
    }

    // 1. Load user's taste profile, favorites, playlists, recent history & dismissals (DB only — 0 YouTube quota!)
    let topGenres: Record<string, number> = {};
    let topArtists: Record<string, ArtistAffinityEntry> = {};
    let topCountries: Record<string, number> = {};
    let topLanguages: Record<string, number> = {};
    let topCategories: Record<string, number> = {};
    let skipPenaltyArtists: Record<string, number> = {};
    let skipPenaltyVideos: Record<string, number> = {};
    const favoriteVideoIds = new Set<string>();
    const playlistVideoIds = new Set<string>();
    const savedVideoIds = new Set<string>();
    const playlistArtistCounts = new Map<string, { name: string; count: number; fromPlaylist: boolean }>();
    const recentCooldown25 = new Set<string>();
    const recentCooldown50 = new Set<string>();
    const dismissedVideoIds = new Set<string>();
    const userSavedItems: YouTubeMusicItem[] = [];

    const recordLibraryArtist = (rawArtist: string | null | undefined, fromPlaylist: boolean) => {
      if (!rawArtist) return;
      const parts = rawArtist
        .split(/\s*(?:,|&|feat\.?|ft\.?|x)\s*/i)
        .map((p) => p.trim())
        .filter(
          (p) =>
            p.length >= 2 &&
            !['unknown artist', 'youtube', 'youtube artist', 'various artists'].includes(
              p.toLowerCase(),
            ),
        );
      for (const name of parts) {
        const key = name.toLowerCase();
        const prev = playlistArtistCounts.get(key);
        if (prev) {
          prev.count += fromPlaylist ? 2 : 1;
          if (fromPlaylist) prev.fromPlaylist = true;
        } else {
          playlistArtistCounts.set(key, {
            name,
            count: fromPlaylist ? 2 : 1,
            fromPlaylist,
          });
        }
      }
    };

    if (params.userId) {
      const [profile, favorites, favoriteArtists, playlists, recent, feedback] = await Promise.all([
        this.taste.recomputeTasteProfile(params.userId),
        this.prisma.favoriteSong.findMany({
          where: { userId: params.userId },
          orderBy: { createdAt: 'desc' },
          take: 50,
        }),
        this.prisma.favoriteArtist.findMany({
          where: { userId: params.userId },
          orderBy: { createdAt: 'desc' },
          take: 25,
        }),
        this.prisma.playlist.findMany({
          where: { ownerId: params.userId },
          include: { items: { take: 50 } },
        }),
        this.prisma.recentlyPlayed.findMany({
          where: { userId: params.userId },
          orderBy: { playedAt: 'desc' },
          take: 50,
        }),
        this.prisma.recommendationFeedback.findMany({
          where: {
            userId: params.userId,
            action: {
              in: [RecommendationFeedbackAction.DISMISSED, RecommendationFeedbackAction.SKIPPED],
            },
          },
          orderBy: { createdAt: 'desc' },
          take: 80,
          select: { videoId: true, action: true },
        }),
      ]);

      topGenres = (profile.topGenres || {}) as Record<string, number>;
      topArtists = (profile.topArtists || {}) as unknown as Record<string, ArtistAffinityEntry>;
      topCountries = (profile.topCountries || {}) as Record<string, number>;
      topLanguages = (profile.topLanguages || {}) as Record<string, number>;
      topCategories = (profile.topCategories || {}) as Record<string, number>;
      skipPenaltyArtists = (profile.skipPenaltyArtists || {}) as Record<string, number>;
      skipPenaltyVideos = (profile.skipPenaltyVideos || {}) as Record<string, number>;

      for (const fa of favoriteArtists) {
        recordLibraryArtist(fa.artistName, true);
      }

      for (const fav of favorites) {
        favoriteVideoIds.add(fav.videoId);
        savedVideoIds.add(fav.videoId);
        recordLibraryArtist(fav.artistRef, false);
        userSavedItems.push({
          videoId: fav.videoId,
          title: fav.titleRef,
          rawTitle: fav.titleRef,
          artist: fav.artistRef,
          channelId: fav.channelId || '',
          channelTitle: fav.channelTitle || fav.artistRef,
          thumbnailUrl:
            fav.thumbnailUrl || `https://i.ytimg.com/vi/${fav.videoId}/hqdefault.jpg`,
          durationSec: fav.durationSec,
          publishedAt: fav.createdAt.toISOString(),
          contentType: fav.contentType || VideoContentType.OTHER,
          contentTypeLabel: 'Saved Favorite',
          verifiedOfficial: fav.verifiedOfficial,
          availability: 'AVAILABLE',
          embeddable: true,
          youtubeUrl: `https://www.youtube.com/watch?v=${fav.videoId}`,
          genre: fav.genre,
          countryCode: fav.countryCode,
          language: fav.language,
          metadataFetchedAt: fav.metadataRefreshedAt.toISOString(),
        });
      }

      for (const pl of playlists) {
        for (const item of pl.items) {
          playlistVideoIds.add(item.videoId);
          savedVideoIds.add(item.videoId);
          recordLibraryArtist(item.artistRef, true);
          if (!favoriteVideoIds.has(item.videoId)) {
            userSavedItems.push({
              videoId: item.videoId,
              title: item.titleRef,
              rawTitle: item.titleRef,
              artist: item.artistRef,
              channelId: item.channelId || '',
              channelTitle: item.channelTitle || item.artistRef,
              thumbnailUrl:
                item.thumbnailUrl || `https://i.ytimg.com/vi/${item.videoId}/hqdefault.jpg`,
              durationSec: item.durationSec,
              publishedAt: item.addedAt.toISOString(),
              contentType: item.contentType || VideoContentType.OTHER,
              contentTypeLabel: 'Playlist Track',
              verifiedOfficial: false,
              availability: 'AVAILABLE',
              embeddable: true,
              youtubeUrl: `https://www.youtube.com/watch?v=${item.videoId}`,
              genre: item.genre,
              countryCode: item.countryCode,
              language: item.language,
              metadataFetchedAt: item.metadataRefreshedAt.toISOString(),
            });
          }
        }
      }

      recent.forEach((r, idx) => {
        if (idx < 25) recentCooldown25.add(r.videoId);
        recentCooldown50.add(r.videoId);
      });

      for (const fb of feedback) {
        if (fb.action === RecommendationFeedbackAction.DISMISSED) {
          dismissedVideoIds.add(fb.videoId);
        }
      }
    }

    const sortedLibraryArtists = Array.from(playlistArtistCounts.values()).sort(
      (a, b) => Number(b.fromPlaylist) - Number(a.fromPlaylist) || b.count - a.count,
    );
    const matchesLibraryArtist = (rawArtist: string): string | null => {
      const lower = rawArtist.trim().toLowerCase();
      if (!lower) return null;
      if (playlistArtistCounts.has(lower)) return playlistArtistCounts.get(lower)!.name;
      for (const [key, info] of playlistArtistCounts.entries()) {
        if (key.length >= 3 && (lower.includes(key) || key.includes(lower))) {
          return info.name;
        }
      }
      return null;
    };

    const sortedTopArtists = Object.values(topArtists)
      .filter((a) => a.score > 0)
      .sort((a, b) => b.score - a.score);
    const sortedTopGenres = Object.entries(topGenres)
      .filter(([, s]) => s > 0)
      .sort((a, b) => b[1] - a[1]);
    const sortedTopCountries = Object.entries(topCountries)
      .filter(([, s]) => s > 0)
      .sort((a, b) => b[1] - a[1]);

    // 2. Build candidate pool — CACHE-FIRST! Zero search.list calls unless strictly empty!
    const candidateMap = new Map<string, YouTubeMusicItem>();
    const addCandidates = (items: YouTubeMusicItem[], allowSaved = !excludeSaved) => {
      for (const item of items) {
        if (
          !item.videoId ||
          excludeSet.has(item.videoId) ||
          dismissedVideoIds.has(item.videoId) ||
          (!allowSaved && savedVideoIds.has(item.videoId)) ||
          item.embeddable === false ||
          (item.availability && item.availability !== 'AVAILABLE')
        ) {
          continue;
        }
        if (!candidateMap.has(item.videoId)) {
          candidateMap.set(item.videoId, item);
        }
      }
    };

    const apiConfigured = this.youtube.isConfigured();
    const quotaStatus = await this.youtube.getQuotaStatus();
    let warning: string | undefined;
    let quotaExceeded = quotaStatus.quotaExhaustedToday;
    let errorCode: YouTubeErrorCode = !apiConfigured
      ? 'API_NOT_CONFIGURED'
      : quotaExceeded
        ? 'QUOTA_EXCEEDED'
        : null;

    // Step 2a: Pull from shared cached Discovery pool first (0 units!)
    const preferredBuckets: string[] = [];
    if (mode === 'kyrgyz_mix') {
      preferredBuckets.push('region:KG', 'cat:popular-kyrgyz-songs', 'cat:kyrgyz-pop', 'cat:kyrgyz-rap');
    } else if (mode === 'kazakh_mix') {
      preferredBuckets.push('region:KZ', 'cat:popular-kazakh-songs', 'cat:kazakh-pop', 'cat:kazakh-indie');
    } else if (mode === 'regional_mix') {
      preferredBuckets.push('region:KG', 'region:KZ', 'region:TR', 'region:UZ', 'cat:central-asian-trending');
    } else if (mode === 'genre_mix' && params.genre) {
      preferredBuckets.push(`genre:${params.genre}`, `cat:${params.genre.toLowerCase().replace(/\s+/g, '-')}`);
    } else if (mode === 'global_hits') {
      preferredBuckets.push('region:US', 'region:GB', 'region:KR');
    } else {
      for (const [c] of sortedTopCountries.slice(0, 2)) preferredBuckets.push(`region:${c}`);
      for (const [g] of sortedTopGenres.slice(0, 2)) preferredBuckets.push(`genre:${g}`);
      preferredBuckets.push('all');
    }

    const pooled = await this.youtube.getCandidatePool(preferredBuckets);
    addCandidates(pooled);

    // Include user's saved favorites/playlists in mixed Smart Shuffle modes (never in unsaved-only recommendation feeds!)
    if (!excludeSaved && (mode === 'favorites_mix' || mode === 'my_taste')) {
      addCandidates(userSavedItems, true);
    }

    // Step 2b: If cached pool is still smaller than `limit * 2`, warm using 1-unit videos.list(mostPopular) ONLY (never 100-unit search.list on queue extensions!)
    if (apiConfigured && candidateMap.size < limit * 2) {
      if (mode === 'global_hits' || mode === 'my_taste' || mode === 'discover' || mode === 'favorites_mix') {
        const regionsToWarm =
          mode === 'discover' ? ['GB', 'KR', 'JP', 'RU'] : ['US', 'GB', 'KZ', 'RU', 'KR'];
        const warmed = await Promise.all(
          regionsToWarm.map((r) =>
            this.youtube.getMostPopularMusic({
              regionCode: r,
              maxResults: 20,
              allowSearchFallback: false,
            }),
          ),
        );
        for (const w of warmed) {
          addCandidates(w.items);
          if (w.quotaExceeded) {
            quotaExceeded = true;
            errorCode = 'QUOTA_EXCEEDED';
            warning = w.warning;
          }
        }
      } else if (mode === 'kazakh_mix') {
        const kz = await this.youtube.getMostPopularMusic({
          regionCode: 'KZ',
          maxResults: 25,
          allowSearchFallback: false,
        });
        addCandidates(kz.items);
      } else if (mode === 'regional_mix') {
        const [kz, tr] = await Promise.all([
          this.youtube.getMostPopularMusic({ regionCode: 'KZ', maxResults: 18, allowSearchFallback: false }),
          this.youtube.getMostPopularMusic({ regionCode: 'TR', maxResults: 15, allowSearchFallback: false }),
        ]);
        addCandidates(kz.items);
        addCandidates(tr.items);
      }
    }

    // Step 2c: Only for niche modes (`kyrgyz_mix` or `genre_mix`) when pool has < 8 items AND NOT an auto-extension AND search budget allows -> at most ONE 8h-cached category fetch!
    if (
      apiConfigured &&
      !params.isNextExtension &&
      candidateMap.size < 8 &&
      !quotaStatus.searchLimitReached
    ) {
      if (mode === 'kyrgyz_mix') {
        const kgCat = await this.discovery.fetchCategory(
          findDiscoveryCategory('popular-kyrgyz-songs')!,
          undefined,
          20,
        );
        addCandidates(kgCat.items);
        if (kgCat.quotaExceeded) {
          quotaExceeded = true;
          errorCode = 'QUOTA_EXCEEDED';
          warning = kgCat.warning;
        }
      } else if (mode === 'genre_mix') {
        const targetGenre = (params.genre || sortedTopGenres[0]?.[0] || 'Pop').trim();
        const cat =
          findDiscoveryCategory(targetGenre.toLowerCase()) ||
          findDiscoveryCategory(targetGenre.toLowerCase().replace(/\s+/g, '-'));
        if (cat) {
          const res = await this.discovery.fetchCategory(cat, undefined, 20);
          addCandidates(res.items);
          if (res.quotaExceeded) {
            quotaExceeded = true;
            errorCode = 'QUOTA_EXCEEDED';
            warning = res.warning;
          }
        } else {
          const res = await this.youtube.searchMusic({
            query: `${targetGenre} official music video`,
            maxResults: 20,
            genreHint: targetGenre,
            cacheTtlSec: POPULAR_CACHE_TTL_SEC,
          });
          addCandidates(res.items);
          if (res.quotaExceeded) {
            quotaExceeded = true;
            errorCode = 'QUOTA_EXCEEDED';
            warning = res.warning;
          }
        }
      }
    }

    // Step 2c-bis: Fetch UNSAVED songs by the user's playlist/favorite artists (8h-cached search, max 2 artists)
    const shouldEnrichArtists =
      Boolean(params.userId) &&
      apiConfigured &&
      !quotaStatus.searchLimitReached &&
      (params.allowArtistEnrichment ?? !params.isNextExtension) &&
      ['my_taste', 'discover', 'favorites_mix'].includes(mode) &&
      sortedLibraryArtists.length > 0;

    if (shouldEnrichArtists) {
      let searchesDone = 0;
      for (const libArtist of sortedLibraryArtists.slice(0, 5)) {
        if (searchesDone >= 2) break;
        const libKey = libArtist.name.toLowerCase();
        const unsavedMatchesInPool = Array.from(candidateMap.values()).filter(
          (c) =>
            !savedVideoIds.has(c.videoId) &&
            (c.artist.toLowerCase().includes(libKey) || libKey.includes(c.artist.toLowerCase())),
        ).length;

        if (unsavedMatchesInPool < 3) {
          searchesDone++;
          const artistSearch = await this.youtube.searchMusic({
            query: `${libArtist.name} official music`,
            maxResults: 12,
            cacheTtlSec: DISCOVERY_CATEGORY_TTL_SEC,
            cacheNamespace: 'discovery',
          });
          addCandidates(artistSearch.items);
          if (artistSearch.quotaExceeded) {
            quotaExceeded = true;
            errorCode = 'QUOTA_EXCEEDED';
            warning = artistSearch.warning;
            break;
          }
        }
      }
    }

    // Final safety fallback: if still empty (e.g. niche mode during quota exhaustion), pull from global cached pool + user saved songs!
    if (candidateMap.size < 4) {
      const globalPooled = await this.youtube.getCandidatePool(['all']);
      addCandidates(globalPooled, !excludeSaved);
      if (!excludeSaved || candidateMap.size === 0) {
        addCandidates(userSavedItems, true);
      }
    }

    if (!apiConfigured) {
      warning =
        'YouTube Data API v3 key is not configured. Add YOUTUBE_API_KEY in apps/api/.env.';
    } else if (quotaExceeded && !warning) {
      warning =
        'YouTube API daily quota limit reached (QUOTA_EXCEEDED). Smart Shuffle is running from cached Discovery tracks and your saved library.';
    }

    // 3. Score candidates using real TUNIFY Taste Profile + playlist-artist unsaved matching
    const modernKyrgyzArtists = [
      'bakr',
      'бакр',
      'begish',
      'бегиш',
      'ulukmanapo',
      'улукманапо',
      'jax',
      'freeman',
      'tamga',
      'тамга',
      'bayastan',
      'баястан',
    ];
    const genreTokens = (g: string) =>
      g
        .toLowerCase()
        .split(/[\s/-]+/)
        .filter((w) => w.length >= 3);

    const scored = Array.from(candidateMap.values()).map((item) => {
      let score = 20;
      const reasons: string[] = [];
      const artistKey = item.artist.trim().toLowerCase();
      const artistEntry = topArtists[artistKey];
      const isFavorite = favoriteVideoIds.has(item.videoId);
      const isInPlaylist = playlistVideoIds.has(item.videoId);
      const isSaved = isFavorite || isInPlaylist;
      const matchedLibArtist = matchesLibraryArtist(item.artist);

      if (!isSaved && matchedLibArtist) {
        score += 34;
        reasons.push(`New from ${matchedLibArtist} (from your playlist)`);
      } else if (!isSaved && artistEntry && artistEntry.score > 0) {
        const boost = Math.min(24, artistEntry.score * 2.4);
        score += mode === 'discover' ? 10 : boost;
        reasons.push(`Based on your history (${item.artist})`);
      } else if (artistEntry && artistEntry.score > 0) {
        const boost = Math.min(22, artistEntry.score * 2.1);
        score += mode === 'discover' ? -4 : boost;
        if (mode !== 'discover') reasons.push(`Because you listen to ${item.artist}`);
      } else if (mode === 'discover') {
        score += 12;
        reasons.push('New artist discovery');
      }

      if (item.genre) {
        if (topGenres[item.genre] > 0) {
          score += Math.min(22, topGenres[item.genre] * 2.2);
          if (reasons.length === 0) reasons.push(`Matches your ${item.genre} taste`);
        } else {
          const itemWords = genreTokens(item.genre);
          let bestGenreBoost = 0;
          for (const [ug, weight] of sortedTopGenres) {
            const uWords = genreTokens(ug);
            if (itemWords.some((w) => uWords.includes(w))) {
              bestGenreBoost = Math.max(bestGenreBoost, Math.min(14, weight * 1.6));
            }
          }
          if (bestGenreBoost > 0) {
            score += bestGenreBoost;
            if (reasons.length === 0) reasons.push(`Similar ${item.genre} vibe`);
          }
        }
      }

      if (item.countryCode && topCountries[item.countryCode.toUpperCase()] > 0) {
        score += Math.min(12, topCountries[item.countryCode.toUpperCase()] * 1.5);
        if (reasons.length === 0) reasons.push(`Matches your regional preference (${item.countryCode})`);
      }

      if (item.language && topLanguages[item.language.toLowerCase()] > 0) {
        score += Math.min(10, topLanguages[item.language.toLowerCase()] * 1.4);
      }

      if (item.category && topCategories[item.category] > 0) {
        score += Math.min(8, topCategories[item.category]);
      }

      if (mode === 'kyrgyz_mix' || item.countryCode === 'KG') {
        const hay = `${item.artist} ${item.title} ${item.rawTitle}`.toLowerCase();
        if (modernKyrgyzArtists.some((a) => hay.includes(a))) {
          score += 18;
        }
        const year = item.publishedAt ? new Date(item.publishedAt).getFullYear() : 2024;
        if (year >= 2021) score += 8;
        else if (year > 0 && year < 2019 && mode === 'kyrgyz_mix') score -= 14;
      }

      if (isFavorite) {
        score += mode === 'favorites_mix' ? 16 : mode === 'discover' ? -30 : 8;
        if (mode !== 'discover' && reasons.length === 0) reasons.push('From your Favorites');
      } else if (isInPlaylist) {
        score += mode === 'discover' ? -30 : 7;
        if (mode !== 'discover' && reasons.length === 0) reasons.push('From your Playlist');
      }

      if (item.verifiedOfficial) score += 4;
      score += computeMusicQualityScore(item) * 0.9;
      if (skipPenaltyVideos[item.videoId]) score -= skipPenaltyVideos[item.videoId] * 10;
      if (skipPenaltyArtists[artistKey]) score -= skipPenaltyArtists[artistKey] * 5;

      if (recentCooldown25.has(item.videoId)) score -= 45;
      else if (recentCooldown50.has(item.videoId)) score -= 20;

      score += Math.random() * 2.5;

      const defaultModeReason: Record<SmartShuffleMode, string> = {
        my_taste: 'Tailored to your TUNIFY Taste Profile',
        discover: 'Fresh discovery curated for you',
        global_hits: 'Popular worldwide on YouTube Music',
        regional_mix: 'Central Asian regional discovery',
        kyrgyz_mix: 'Kyrgyz music mix',
        kazakh_mix: 'Kazakh music mix',
        genre_mix: `${params.genre || item.genre || 'Genre'} Smart Mix`,
        favorites_mix: 'Inspired by your Favorite Songs',
      };

      return {
        item: {
          ...item,
          recommendationScore: Number(score.toFixed(1)),
          recommendationReason: reasons[0] || defaultModeReason[mode],
        },
        score,
        isFamiliar: isSaved,
      };
    });

    // 4. Interleave saved playlist/favorites & unsaved similar/artist songs + prevent back-to-back same artist
    scored.sort((a, b) => b.score - a.score);
    const familiarPool = scored.filter((s) => s.isFamiliar);
    const freshPool = scored.filter((s) => !s.isFamiliar);
    const ordered: YouTubeMusicItem[] = [];

    const wantFreshRatio =
      excludeSaved
        ? 1
        : mode === 'favorites_mix' || mode === 'my_taste'
          ? 0.55
          : 0.75;

    const pickNext = (pool: typeof scored, lastArtist: string | null) => {
      const idx = pool.findIndex(
        (entry) => entry.item.artist.trim().toLowerCase() !== lastArtist,
      );
      if (idx >= 0) return pool.splice(idx, 1)[0];
      return pool.shift();
    };

    let turn = 0;
    while (ordered.length < limit && (familiarPool.length > 0 || freshPool.length > 0)) {
      const lastArtist = ordered.length
        ? ordered[ordered.length - 1].artist.trim().toLowerCase()
        : null;
      const shouldPickFresh =
        freshPool.length > 0 &&
        (familiarPool.length === 0 || wantFreshRatio >= 1 || turn % 2 === 0 || Math.random() < wantFreshRatio);

      const chosen = shouldPickFresh
        ? pickNext(freshPool, lastArtist)
        : pickNext(familiarPool, lastArtist);
      if (chosen) ordered.push(chosen.item);
      turn++;
    }

    if (params.userId && ordered.length > 0) {
      await this.prisma.recommendationFeedback
        .createMany({
          data: ordered.slice(0, 5).map((item) => ({
            userId: params.userId!,
            videoId: item.videoId,
            mode,
            action: RecommendationFeedbackAction.SERVED,
            score: item.recommendationScore || 0,
            reason: item.recommendationReason,
          })),
        })
        .catch(() => {});
    }

    const result = {
      mode,
      modeInfo: SMART_SHUFFLE_MODES.find((m) => m.id === mode),
      genre: params.genre || null,
      algoVersion: SMART_SHUFFLE_ALGO_VERSION,
      items: ordered,
      generatedAt: new Date().toISOString(),
      cached: false,
      apiConfigured,
      quotaExceeded,
      errorCode,
      warning,
      tasteSignalsUsed: {
        topArtists: sortedTopArtists.slice(0, 5).map((a) => a.name),
        topGenres: sortedTopGenres.slice(0, 5).map(([g]) => g),
        topCountries: sortedTopCountries.slice(0, 4).map(([c]) => c),
        recentCooldownCount: recentCooldown25.size,
      },
    };

    if (!params.isNextExtension && excludeSet.size === 0 && ordered.length > 0) {
      await this.cache.set(
        queueCacheKey,
        result,
        CACHE_TTL.SMART_SHUFFLE_QUEUE,
        'smartShuffle',
      );
    }

    return result;
  }

  async recordFeedback(
    userId: string,
    dto: {
      videoId: string;
      mode?: string;
      action: RecommendationFeedbackAction;
      reason?: string;
    },
  ) {
    await this.prisma.recommendationFeedback.create({
      data: {
        userId,
        videoId: dto.videoId,
        mode: dto.mode || 'my_taste',
        action: dto.action,
        reason: dto.reason,
      },
    });
    return { ok: true };
  }

  async getRecommendedForYou(userId?: string, limit = 12) {
    const cacheKey = `${CACHE_PREFIX.RECOMMENDATIONS}smart:${userId || 'anon'}:recommended:${limit}:${SMART_SHUFFLE_ALGO_VERSION}`;
    const cached = await this.cache.get<Record<string, unknown>>(cacheKey, {
      namespace: 'smartShuffle',
      apiCallsSavedOnHit: 1,
    });
    if (cached) return { ...cached, cached: true };

    const res = await this.generateQueue({
      userId,
      mode: userId ? 'my_taste' : 'global_hits',
      limit,
      isNextExtension: true, // Strictly pool-only unless user has playlist/favorite artists to enrich
      excludeSaved: Boolean(userId),
      allowArtistEnrichment: Boolean(userId),
    });
    const payload = {
      title: 'Recommended For You',
      items: res.items,
      generatedAt: res.generatedAt,
      tasteSignalsUsed: res.tasteSignalsUsed,
      apiConfigured: res.apiConfigured,
      quotaExceeded: res.quotaExceeded,
      errorCode: res.errorCode,
      warning: res.warning,
    };
    if (res.items.length > 0) {
      await this.cache.set(cacheKey, payload, CACHE_TTL.SMART_SHUFFLE_QUEUE, 'smartShuffle');
    }
    return payload;
  }

  async getDiscoverWeekly(userId?: string, limit = 16) {
    const cacheKey = `${CACHE_PREFIX.RECOMMENDATIONS}smart:${userId || 'anon'}:discover_weekly:${limit}:${SMART_SHUFFLE_ALGO_VERSION}`;
    const cached = await this.cache.get<Record<string, unknown>>(cacheKey, {
      namespace: 'smartShuffle',
      apiCallsSavedOnHit: 1,
    });
    if (cached) return { ...cached, cached: true };

    const res = await this.generateQueue({
      userId,
      mode: 'discover',
      limit,
      isNextExtension: true, // Strictly pool-only unless user has playlist/favorite artists to enrich
      excludeSaved: true,
      allowArtistEnrichment: Boolean(userId),
    });
    const payload = {
      title: 'Discover Weekly',
      subtitle: 'Fresh artists & songs selected outside your recent rotation',
      items: res.items,
      generatedAt: res.generatedAt,
      tasteSignalsUsed: res.tasteSignalsUsed,
      apiConfigured: res.apiConfigured,
      quotaExceeded: res.quotaExceeded,
      errorCode: res.errorCode,
      warning: res.warning,
    };
    if (res.items.length > 0) {
      await this.cache.set(cacheKey, payload, CACHE_TTL.SMART_SHUFFLE_QUEUE, 'smartShuffle');
    }
    return payload;
  }

  /**
   * Returns genuinely similar, high-quality songs to keep playback flowing continuously
   * even when the user starts from a single song or a small Favorites list.
   */
  async getSimilarSongs(params: {
    userId?: string;
    videoId: string;
    title?: string;
    artist?: string;
    channelId?: string;
    genre?: string;
    countryCode?: string;
    language?: string;
    category?: string;
    excludeVideoIds?: string[];
    limit?: number;
  }) {
    const limit = Math.min(20, Math.max(6, params.limit || 12));
    const excludeSet = new Set<string>([params.videoId, ...(params.excludeVideoIds || [])]);
    const seedArtist = (params.artist || '').trim();
    const seedArtistLower = seedArtist.toLowerCase();
    const seedTitleLower = (params.title || '').trim().toLowerCase();
    const seedGenreLower = (params.genre || '').trim().toLowerCase();
    const seedLangLower = (params.language || '').trim().toLowerCase();
    const seedCountryUpper = (params.countryCode || '').trim().toUpperCase();
    const seedCategoryLower = (params.category || '').trim().toLowerCase();

    let topGenres: Record<string, number> = {};
    let topArtists: Record<string, ArtistAffinityEntry> = {};
    let skipPenaltyArtists: Record<string, number> = {};
    let skipPenaltyVideos: Record<string, number> = {};
    const dismissedVideoIds = new Set<string>();
    const userSavedItems: YouTubeMusicItem[] = [];

    if (params.userId) {
      const [profile, favorites, feedback] = await Promise.all([
        this.taste.recomputeTasteProfile(params.userId),
        this.prisma.favoriteSong.findMany({
          where: { userId: params.userId },
          orderBy: { createdAt: 'desc' },
          take: 40,
        }),
        this.prisma.recommendationFeedback.findMany({
          where: {
            userId: params.userId,
            action: RecommendationFeedbackAction.DISMISSED,
          },
          orderBy: { createdAt: 'desc' },
          take: 60,
          select: { videoId: true },
        }),
      ]);

      topGenres = (profile.topGenres || {}) as Record<string, number>;
      topArtists = (profile.topArtists || {}) as unknown as Record<string, ArtistAffinityEntry>;
      skipPenaltyArtists = (profile.skipPenaltyArtists || {}) as Record<string, number>;
      skipPenaltyVideos = (profile.skipPenaltyVideos || {}) as Record<string, number>;
      for (const fb of feedback) dismissedVideoIds.add(fb.videoId);

      for (const fav of favorites) {
        userSavedItems.push({
          videoId: fav.videoId,
          title: fav.titleRef,
          rawTitle: fav.titleRef,
          artist: fav.artistRef,
          channelId: fav.channelId || '',
          channelTitle: fav.channelTitle || fav.artistRef,
          thumbnailUrl:
            fav.thumbnailUrl || `https://i.ytimg.com/vi/${fav.videoId}/hqdefault.jpg`,
          durationSec: fav.durationSec,
          publishedAt: fav.createdAt.toISOString(),
          contentType: fav.contentType || VideoContentType.OTHER,
          contentTypeLabel: 'Saved Favorite',
          verifiedOfficial: fav.verifiedOfficial,
          availability: 'AVAILABLE',
          embeddable: true,
          youtubeUrl: `https://www.youtube.com/watch?v=${fav.videoId}`,
          genre: fav.genre,
          countryCode: fav.countryCode,
          language: fav.language,
          metadataFetchedAt: fav.metadataRefreshedAt.toISOString(),
        });
      }
    }

    const candidateMap = new Map<string, YouTubeMusicItem>();
    const addCandidates = (items: YouTubeMusicItem[]) => {
      for (const item of items) {
        if (
          !item.videoId ||
          excludeSet.has(item.videoId) ||
          dismissedVideoIds.has(item.videoId) ||
          item.embeddable === false ||
          (item.availability && item.availability !== 'AVAILABLE')
        ) {
          continue;
        }
        if (!candidateMap.has(item.videoId)) {
          candidateMap.set(item.videoId, item);
        }
      }
    };

    const buckets = ['all', 'region:US', 'region:GB', 'region:KZ', 'region:RU'];
    if (seedCountryUpper) buckets.unshift(`region:${seedCountryUpper}`);
    if (seedGenreLower) buckets.unshift(`genre:${seedGenreLower}`);
    if (seedCategoryLower) buckets.unshift(`cat:${seedCategoryLower}`);

    const pooled = await this.youtube.getCandidatePool(buckets);
    addCandidates(pooled);
    addCandidates(userSavedItems);

    const apiConfigured = this.youtube.isConfigured();
    const quotaStatus = await this.youtube.getQuotaStatus();

    // Warm 1-unit popular charts if pool is thin
    if (apiConfigured && candidateMap.size < 20) {
      const regions = Array.from(
        new Set(
          [
            seedCountryUpper && /^[A-Z]{2}$/.test(seedCountryUpper) ? seedCountryUpper : '',
            'US',
            'GB',
            'KZ',
            'RU',
          ].filter(Boolean),
        ),
      ).slice(0, 4);

      const warmed = await Promise.all(
        regions.map((r) =>
          this.youtube.getMostPopularMusic({
            regionCode: r,
            maxResults: 20,
            allowSearchFallback: false,
          }),
        ),
      );
      for (const w of warmed) addCandidates(w.items);
    }

    // Count how many close artist/genre/language matches we already have in pool
    const isCloseMatch = (item: YouTubeMusicItem): boolean => {
      const itemArtist = item.artist.trim().toLowerCase();
      if (params.channelId && item.channelId && item.channelId === params.channelId) return true;
      if (seedArtistLower && (itemArtist === seedArtistLower || itemArtist.includes(seedArtistLower))) {
        return true;
      }
      if (seedGenreLower && item.genre && item.genre.toLowerCase() === seedGenreLower) return true;
      if (seedLangLower && item.language && item.language.toLowerCase() === seedLangLower) return true;
      return false;
    };

    const existingCloseCount = Array.from(candidateMap.values()).filter(isCloseMatch).length;
    const isGenericArtist =
      !seedArtistLower ||
      seedArtistLower.length < 2 ||
      ['unknown artist', 'youtube', 'youtube artist'].includes(seedArtistLower);

    // At most ONE 8-hour cached search by seed artist/genre if pool lacks close matches
    if (
      apiConfigured &&
      existingCloseCount < 4 &&
      !isGenericArtist &&
      !quotaStatus.searchLimitReached
    ) {
      const searchQuery = params.genre
        ? `${seedArtist} ${params.genre}`
        : `${seedArtist} official music`;
      const relatedSearch = await this.youtube.searchMusic({
        query: searchQuery,
        regionCode: seedCountryUpper && /^[A-Z]{2}$/.test(seedCountryUpper) ? seedCountryUpper : undefined,
        relevanceLanguage: seedLangLower || undefined,
        maxResults: 15,
        genreHint: params.genre || undefined,
        cacheTtlSec: DISCOVERY_CATEGORY_TTL_SEC,
        cacheNamespace: 'discovery',
      });
      addCandidates(relatedSearch.items);
    }

    const extractTokens = (text: string): Set<string> =>
      new Set(
        text
          .toLowerCase()
          .replace(/[^\p{L}\p{N}\s]/gu, ' ')
          .split(/\s+/)
          .filter((t) => t.length >= 3 && !['official', 'video', 'music', 'audio', 'feat', 'prod'].includes(t)),
      );

    const seedTokens = extractTokens(`${seedTitleLower} ${seedArtistLower} ${seedGenreLower}`);
    const genreWords = extractTokens(seedGenreLower);

    const scored = Array.from(candidateMap.values()).map((item) => {
      let score = 15;
      let reason = '';
      const itemArtistLower = item.artist.trim().toLowerCase();
      const itemGenreLower = (item.genre || '').trim().toLowerCase();
      const itemLangLower = (item.language || '').trim().toLowerCase();
      const itemCountryUpper = (item.countryCode || '').trim().toUpperCase();

      const sameArtist =
        (Boolean(params.channelId) && item.channelId === params.channelId) ||
        (Boolean(seedArtistLower) &&
          !isGenericArtist &&
          (itemArtistLower === seedArtistLower ||
            itemArtistLower.includes(seedArtistLower) ||
            seedArtistLower.includes(itemArtistLower)));

      if (sameArtist) {
        score += 34;
        reason = `More from ${seedArtist}`;
      }

      if (seedGenreLower && itemGenreLower) {
        if (itemGenreLower === seedGenreLower) {
          score += 24;
          if (!reason) reason = `Similar ${item.genre} vibe`;
        } else {
          const itemGenreWords = extractTokens(itemGenreLower);
          let overlap = 0;
          for (const w of genreWords) {
            if (itemGenreWords.has(w)) overlap++;
          }
          if (overlap > 0) {
            score += 14;
            if (!reason) reason = `Similar ${item.genre} vibe`;
          }
        }
      }

      if (seedLangLower && itemLangLower && seedLangLower === itemLangLower) {
        score += 18;
        if (!reason && params.title) reason = `Similar to ${params.title}`;
      }

      if (seedCountryUpper && itemCountryUpper && seedCountryUpper === itemCountryUpper) {
        score += 15;
        if (!reason) reason = `Popular in ${itemCountryUpper}`;
      }

      if (seedCategoryLower && item.category?.toLowerCase() === seedCategoryLower) {
        score += 12;
      }

      const itemTokens = extractTokens(`${item.title} ${item.artist} ${(item.tags || []).join(' ')}`);
      let tokenHits = 0;
      for (const tok of seedTokens) {
        if (itemTokens.has(tok)) tokenHits++;
      }
      if (tokenHits > 0) {
        score += Math.min(15, tokenHits * 5);
        if (!reason && params.title) reason = `Similar to ${params.title}`;
      }

      // Popularity & official quality
      score += computeMusicQualityScore(item) * 0.75;

      // Light personal taste boost & skip penalty
      if (item.genre && topGenres[item.genre] > 0) {
        score += Math.min(6, topGenres[item.genre] * 0.8);
      }
      if (topArtists[itemArtistLower]?.score > 0) {
        score += Math.min(6, topArtists[itemArtistLower].score * 0.8);
      }
      if (skipPenaltyVideos[item.videoId]) score -= skipPenaltyVideos[item.videoId] * 10;
      if (skipPenaltyArtists[itemArtistLower]) score -= skipPenaltyArtists[itemArtistLower] * 5;

      score += Math.random() * 2;

      return {
        item: {
          ...item,
          recommendationScore: Number(score.toFixed(1)),
          recommendationReason:
            reason || (params.title ? `Up next after ${params.title}` : 'Recommended next'),
        },
        score,
        sameArtist,
        artistKey: itemArtistLower,
      };
    });

    scored.sort((a, b) => b.score - a.score);

    // Build diverse queue: max 3 tracks from the exact seed artist, no back-to-back same artist
    const ordered: YouTubeMusicItem[] = [];
    const remaining = [...scored];
    let seedArtistCount = 0;

    while (ordered.length < limit && remaining.length > 0) {
      const lastArtist = ordered.length
        ? ordered[ordered.length - 1].artist.trim().toLowerCase()
        : null;

      let pickIdx = remaining.findIndex(
        (entry) =>
          entry.artistKey !== lastArtist &&
          (!entry.sameArtist || seedArtistCount < 3),
      );
      if (pickIdx < 0) {
        pickIdx = remaining.findIndex((entry) => !entry.sameArtist || seedArtistCount < 3);
      }
      if (pickIdx < 0) pickIdx = 0;

      const [picked] = remaining.splice(pickIdx, 1);
      if (picked) {
        if (picked.sameArtist) seedArtistCount++;
        ordered.push(picked.item);
      }
    }

    return {
      items: ordered,
      generatedAt: new Date().toISOString(),
      apiConfigured,
      quotaExceeded: quotaStatus.quotaExhaustedToday,
    };
  }
}
