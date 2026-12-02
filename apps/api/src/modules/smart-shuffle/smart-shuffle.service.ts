import { Injectable } from '@nestjs/common';
import { RecommendationFeedbackAction, VideoContentType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { YouTubeService } from '../youtube/youtube.service';
import { DiscoveryService } from '../discovery/discovery.service';
import { findDiscoveryCategory } from '../discovery/discovery-categories';
import { TasteService, ArtistAffinityEntry } from '../taste/taste.service';
import { YouTubeMusicItem } from '../youtube/youtube.types';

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
   * Generates a taste-aware, non-repetitive Smart Shuffle queue.
   * Balances familiar favorites with fresh discoveries, applies skip/cooldown penalties,
   * and enforces artist spacing so no artist repeats back-to-back.
   */
  async generateQueue(params: {
    userId?: string;
    mode: SmartShuffleMode;
    genre?: string;
    limit?: number;
    excludeVideoIds?: string[];
  }) {
    const mode = SMART_SHUFFLE_MODES.some((m) => m.id === params.mode)
      ? params.mode
      : 'my_taste';
    const limit = Math.min(30, Math.max(8, params.limit || 20));
    const excludeSet = new Set(params.excludeVideoIds || []);

    // 1. Load user's taste profile, favorites, playlists, recent history & dismissals
    let topGenres: Record<string, number> = {};
    let topArtists: Record<string, ArtistAffinityEntry> = {};
    let topCountries: Record<string, number> = {};
    let topLanguages: Record<string, number> = {};
    let topCategories: Record<string, number> = {};
    let skipPenaltyArtists: Record<string, number> = {};
    let skipPenaltyVideos: Record<string, number> = {};
    const favoriteVideoIds = new Set<string>();
    const playlistVideoIds = new Set<string>();
    const recentCooldown25 = new Set<string>();
    const recentCooldown50 = new Set<string>();
    const dismissedVideoIds = new Set<string>();
    const savedFavoriteItems: YouTubeMusicItem[] = [];

    if (params.userId) {
      const [profile, favorites, playlists, recent, feedback] = await Promise.all([
        this.taste.recomputeTasteProfile(params.userId),
        this.prisma.favoriteSong.findMany({
          where: { userId: params.userId },
          orderBy: { createdAt: 'desc' },
          take: 40,
        }),
        this.prisma.playlist.findMany({
          where: { ownerId: params.userId },
          include: { items: { take: 30 } },
        }),
        this.prisma.recentlyPlayed.findMany({
          where: { userId: params.userId },
          orderBy: { playedAt: 'desc' },
          take: 50,
          select: { videoId: true },
        }),
        this.prisma.recommendationFeedback.findMany({
          where: {
            userId: params.userId,
            action: { in: [RecommendationFeedbackAction.DISMISSED, RecommendationFeedbackAction.SKIPPED] },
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

      for (const fav of favorites) {
        favoriteVideoIds.add(fav.videoId);
        savedFavoriteItems.push({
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

    const sortedTopArtists = Object.values(topArtists)
      .filter((a) => a.score > 0)
      .sort((a, b) => b.score - a.score);
    const sortedTopGenres = Object.entries(topGenres)
      .filter(([, s]) => s > 0)
      .sort((a, b) => b[1] - a[1]);
    const sortedTopCountries = Object.entries(topCountries)
      .filter(([, s]) => s > 0)
      .sort((a, b) => b[1] - a[1]);

    // 2. Gather candidate pools based on mode (quota-conscious: max 2-3 category/search calls!)
    const candidateMap = new Map<string, YouTubeMusicItem>();
    const addCandidates = (items: YouTubeMusicItem[]) => {
      for (const item of items) {
        if (!item.videoId || excludeSet.has(item.videoId) || dismissedVideoIds.has(item.videoId)) {
          continue;
        }
        if (!candidateMap.has(item.videoId)) {
          candidateMap.set(item.videoId, item);
        }
      }
    };

    const apiConfigured = this.youtube.isConfigured();
    let warning: string | undefined;

    if (apiConfigured) {
      if (mode === 'global_hits') {
        const [us, gb] = await Promise.all([
          this.youtube.getMostPopularMusic({ regionCode: 'US', maxResults: 20 }),
          this.youtube.getMostPopularMusic({ regionCode: 'GB', maxResults: 15 }),
        ]);
        addCandidates(us.items);
        addCandidates(gb.items);
        warning = us.warning || gb.warning;
      } else if (mode === 'kyrgyz_mix') {
        const [kPop, kRap, kNew] = await Promise.all([
          this.discovery.fetchCategory(findDiscoveryCategory('popular-kyrgyz-songs')!, undefined, 14),
          this.discovery.fetchCategory(findDiscoveryCategory('kyrgyz-rap')!, undefined, 10),
          this.discovery.fetchCategory(findDiscoveryCategory('new-kyrgyz-releases')!, undefined, 10),
        ]);
        addCandidates(kPop.items);
        addCandidates(kRap.items);
        addCandidates(kNew.items);
        warning = kPop.warning;
      } else if (mode === 'kazakh_mix') {
        const [kzPop, kzIndie, kzHipHop] = await Promise.all([
          this.discovery.fetchCategory(findDiscoveryCategory('popular-kazakh-songs')!, undefined, 14),
          this.discovery.fetchCategory(findDiscoveryCategory('kazakh-indie')!, undefined, 10),
          this.discovery.fetchCategory(findDiscoveryCategory('kazakh-hip-hop')!, undefined, 10),
        ]);
        addCandidates(kzPop.items);
        addCandidates(kzIndie.items);
        addCandidates(kzHipHop.items);
        warning = kzPop.warning;
      } else if (mode === 'regional_mix') {
        const [ca, kg, kz, uz] = await Promise.all([
          this.discovery.fetchCategory(findDiscoveryCategory('central-asian-trending')!, undefined, 12),
          this.discovery.fetchCategory(findDiscoveryCategory('kyrgyz-pop')!, undefined, 10),
          this.discovery.fetchCategory(findDiscoveryCategory('popular-kazakh-songs')!, undefined, 10),
          this.discovery.fetchCategory(findDiscoveryCategory('uzbek-music')!, undefined, 8),
        ]);
        addCandidates(ca.items);
        addCandidates(kg.items);
        addCandidates(kz.items);
        addCandidates(uz.items);
        warning = ca.warning;
      } else if (mode === 'genre_mix') {
        const targetGenre = (params.genre || sortedTopGenres[0]?.[0] || 'Pop').trim();
        const cat =
          findDiscoveryCategory(targetGenre.toLowerCase()) ||
          findDiscoveryCategory(targetGenre.toLowerCase().replace(/\s+/g, '-'));
        if (cat) {
          const res = await this.discovery.fetchCategory(cat, undefined, 25);
          addCandidates(res.items);
          warning = res.warning;
        } else {
          const res = await this.youtube.searchMusic({
            query: `${targetGenre} official music video`,
            maxResults: 25,
            genreHint: targetGenre,
            cacheTtlSec: 30 * 60,
          });
          addCandidates(res.items);
          warning = res.warning;
        }
      } else if (mode === 'favorites_mix') {
        // Blend user's saved favorites + personalized related searches
        addCandidates(savedFavoriteItems);
        const seedArtists = sortedTopArtists.slice(0, 2).map((a) => a.name);
        const seedGenre = sortedTopGenres[0]?.[0] || 'Pop';
        const queries =
          seedArtists.length > 0
            ? [`${seedArtists[0]} similar music official video`, `${seedGenre} hits official music video`]
            : ['global music hits official video'];

        const searches = await Promise.all(
          queries.map((q) =>
            this.youtube.searchMusic({
              query: q,
              maxResults: 14,
              genreHint: seedGenre,
              cacheTtlSec: 30 * 60,
            }),
          ),
        );
        searches.forEach((s) => {
          addCandidates(s.items);
          if (!warning && s.warning) warning = s.warning;
        });
      } else if (mode === 'discover') {
        // Focus on new artists & fresh releases in user's favorite genres/regions
        const primaryGenre = sortedTopGenres[0]?.[0] || 'Indie';
        const primaryCountry = sortedTopCountries[0]?.[0] || 'KG';
        const [freshSearch, regionalFresh, globalPop] = await Promise.all([
          this.youtube.searchMusic({
            query: `new ${primaryGenre} artists official music video`,
            maxResults: 15,
            genreHint: primaryGenre,
            order: 'date',
            cacheTtlSec: 30 * 60,
          }),
          this.youtube.getMostPopularMusic({
            regionCode: primaryCountry,
            maxResults: 12,
            fallbackQuery: `${primaryGenre} new music official video`,
          }),
          this.youtube.getMostPopularMusic({ regionCode: 'US', maxResults: 10 }),
        ]);
        addCandidates(freshSearch.items);
        addCandidates(regionalFresh.items);
        addCandidates(globalPop.items);
        warning = freshSearch.warning;
      } else {
        // MY TASTE (default intelligent hybrid): favorites + top artist/genre + regional + global
        addCandidates(savedFavoriteItems.slice(0, 12));
        const topArtist = sortedTopArtists[0]?.name;
        const topGenre = sortedTopGenres[0]?.[0];
        const topCountry = sortedTopCountries[0]?.[0] || 'KG';

        const calls: Array<Promise<{ items: YouTubeMusicItem[]; warning?: string }>> = [
          this.youtube.getMostPopularMusic({ regionCode: 'US', maxResults: 10 }),
          this.youtube.getMostPopularMusic({
            regionCode: topCountry,
            maxResults: 10,
            fallbackQuery:
              topCountry === 'KG'
                ? 'кыргызча хит ырлар клип'
                : `${topGenre || 'pop'} music official video`,
          }),
        ];

        if (topArtist) {
          calls.push(
            this.youtube.searchMusic({
              query: `${topArtist} OR ${topGenre || 'music'} official video`,
              maxResults: 14,
              genreHint: topGenre,
              cacheTtlSec: 30 * 60,
            }),
          );
        } else {
          calls.push(
            this.discovery.fetchCategory(findDiscoveryCategory('popular-kyrgyz-songs')!, undefined, 10),
          );
        }

        const results = await Promise.all(calls);
        for (const r of results) {
          addCandidates(r.items);
          if (!warning && r.warning) warning = r.warning;
        }
      }
    } else {
      // Even without YouTube API key, still return user's saved favorites if present
      addCandidates(savedFavoriteItems);
      warning =
        'YouTube Data API v3 key is not configured. Add YOUTUBE_API_KEY in apps/api/.env to unlock live global Smart Shuffle discovery.';
    }

    // 3. Score every candidate using the user's real Taste Profile
    const scored = Array.from(candidateMap.values()).map((item) => {
      let score = 20;
      const reasons: string[] = [];
      const artistKey = item.artist.trim().toLowerCase();
      const artistEntry = topArtists[artistKey];

      // Artist affinity
      if (artistEntry && artistEntry.score > 0) {
        const boost = Math.min(26, artistEntry.score * 2.5);
        score += mode === 'discover' ? -6 : boost;
        if (mode !== 'discover') reasons.push(`Because you listen to ${item.artist}`);
      } else if (mode === 'discover') {
        score += 14;
        reasons.push('New artist discovery');
      }

      // Genre affinity
      if (item.genre && topGenres[item.genre] > 0) {
        score += Math.min(18, topGenres[item.genre] * 1.8);
        reasons.push(`Matches your ${item.genre} taste`);
      }

      // Regional / Country preference
      if (item.countryCode && topCountries[item.countryCode.toUpperCase()] > 0) {
        score += Math.min(12, topCountries[item.countryCode.toUpperCase()] * 1.5);
        if (reasons.length === 0) reasons.push(`Matches your regional preference (${item.countryCode})`);
      }

      // Language preference
      if (item.language && topLanguages[item.language.toLowerCase()] > 0) {
        score += Math.min(10, topLanguages[item.language.toLowerCase()] * 1.4);
      }

      // Category preference
      if (item.category && topCategories[item.category] > 0) {
        score += Math.min(8, topCategories[item.category]);
      }

      // Favorites / playlist familiarity vs discovery
      const isFavorite = favoriteVideoIds.has(item.videoId);
      const isInPlaylist = playlistVideoIds.has(item.videoId);
      if (isFavorite) {
        score += mode === 'favorites_mix' ? 18 : mode === 'discover' ? -25 : 8;
        if (mode !== 'discover') reasons.push('From your Favorites');
      } else if (isInPlaylist) {
        score += mode === 'discover' ? -15 : 5;
      }

      // Verified official music boost
      if (item.verifiedOfficial) {
        score += 4;
      }

      // Skip penalties
      if (skipPenaltyVideos[item.videoId]) {
        score -= skipPenaltyVideos[item.videoId] * 10;
      }
      if (skipPenaltyArtists[artistKey]) {
        score -= skipPenaltyArtists[artistKey] * 5;
      }

      // Recency cooldown (avoid repeating recently played songs!)
      if (recentCooldown25.has(item.videoId)) {
        score -= 55;
      } else if (recentCooldown50.has(item.videoId)) {
        score -= 25;
      }

      // Small controlled exploration jitter so consecutive shuffles feel fresh
      score += Math.random() * 5;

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
        isFamiliar: isFavorite || isInPlaylist || Boolean(artistEntry && artistEntry.plays >= 2),
      };
    });

    // 4. Interleave familiar music and fresh discoveries + prevent consecutive same-artist tracks
    scored.sort((a, b) => b.score - a.score);

    const familiarPool = scored.filter((s) => s.isFamiliar);
    const freshPool = scored.filter((s) => !s.isFamiliar);
    const ordered: YouTubeMusicItem[] = [];

    const wantFreshRatio =
      mode === 'discover' ? 0.85 : mode === 'favorites_mix' ? 0.5 : mode === 'my_taste' ? 0.45 : 0.7;

    const pickNext = (pool: typeof scored, lastArtist: string | null) => {
      const idx = pool.findIndex(
        (entry) => entry.item.artist.trim().toLowerCase() !== lastArtist,
      );
      if (idx >= 0) {
        return pool.splice(idx, 1)[0];
      }
      return pool.shift();
    };

    while (ordered.length < limit && (familiarPool.length > 0 || freshPool.length > 0)) {
      const lastArtist = ordered.length
        ? ordered[ordered.length - 1].artist.trim().toLowerCase()
        : null;
      const shouldPickFresh =
        freshPool.length > 0 &&
        (familiarPool.length === 0 || Math.random() < wantFreshRatio);

      const chosen = shouldPickFresh
        ? pickNext(freshPool, lastArtist)
        : pickNext(familiarPool, lastArtist);

      if (chosen) ordered.push(chosen.item);
    }

    // Record SERVED telemetry lightly for logged-in users (top 5)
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

    return {
      mode,
      modeInfo: SMART_SHUFFLE_MODES.find((m) => m.id === mode),
      genre: params.genre || null,
      items: ordered,
      generatedAt: new Date().toISOString(),
      apiConfigured,
      warning,
      tasteSignalsUsed: {
        topArtists: sortedTopArtists.slice(0, 5).map((a) => a.name),
        topGenres: sortedTopGenres.slice(0, 5).map(([g]) => g),
        topCountries: sortedTopCountries.slice(0, 4).map(([c]) => c),
        recentCooldownCount: recentCooldown25.size,
      },
    };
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
    const res = await this.generateQueue({
      userId,
      mode: userId ? 'my_taste' : 'global_hits',
      limit,
    });
    return {
      title: 'Recommended For You',
      items: res.items,
      generatedAt: res.generatedAt,
      tasteSignalsUsed: res.tasteSignalsUsed,
      apiConfigured: res.apiConfigured,
      warning: res.warning,
    };
  }

  async getDiscoverWeekly(userId?: string, limit = 16) {
    const res = await this.generateQueue({
      userId,
      mode: 'discover',
      limit,
    });
    return {
      title: 'Discover Weekly',
      subtitle: 'Fresh artists & songs selected outside your recent rotation',
      items: res.items,
      generatedAt: res.generatedAt,
      tasteSignalsUsed: res.tasteSignalsUsed,
      apiConfigured: res.apiConfigured,
      warning: res.warning,
    };
  }
}
