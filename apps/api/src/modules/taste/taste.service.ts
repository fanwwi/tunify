import { Injectable } from '@nestjs/common';
import { PlaybackEventType, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CacheService } from '../../cache/cache.service';
import { CacheInvalidatorService } from '../../cache/cache-invalidator.service';
import { CACHE_TTL, UserCacheKeys } from '../../cache/cache.constants';

export interface ArtistAffinityEntry {
  name: string;
  channelId?: string | null;
  score: number;
  plays: number;
  likes: number;
  skips: number;
  discoveredAt: string;
}

const COUNTRY_LABELS: Record<string, string> = {
  KG: 'Kyrgyzstan',
  KZ: 'Kazakhstan',
  UZ: 'Uzbekistan',
  TJ: 'Tajikistan',
  TR: 'Turkey',
  RU: 'Russia',
  US: 'United States',
  GB: 'United Kingdom',
  KR: 'South Korea',
  JP: 'Japan',
  DE: 'Germany',
  FR: 'France',
  AE: 'UAE',
  EG: 'Egypt',
  IN: 'India',
};

const LANGUAGE_LABELS: Record<string, string> = {
  ky: 'Kyrgyz',
  kk: 'Kazakh',
  ru: 'Russian',
  en: 'English',
  uz: 'Uzbek',
  tg: 'Tajik',
  tr: 'Turkish',
  ko: 'Korean',
  ja: 'Japanese',
  es: 'Spanish',
  ar: 'Arabic',
  hi: 'Hindi',
  fr: 'French',
  de: 'German',
};

@Injectable()
export class TasteService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly invalidator: CacheInvalidatorService,
  ) {}

  /**
   * Recomputes a user's Music Taste Profile exclusively from TUNIFY interactions.
   * Never uses YouTube view counts as TUNIFY plays.
   */
  async recomputeTasteProfile(userId: string) {
    const [favorites, favoriteArtists, playlists, history, interactions, prefs] =
      await Promise.all([
        this.prisma.favoriteSong.findMany({ where: { userId } }),
        this.prisma.favoriteArtist.findMany({ where: { userId } }),
        this.prisma.playlist.findMany({
          where: { ownerId: userId },
          include: { items: true },
        }),
        this.prisma.recentlyPlayed.findMany({
          where: { userId },
          orderBy: { playedAt: 'desc' },
          take: 500,
        }),
        this.prisma.playbackInteraction.findMany({
          where: { userId },
          orderBy: { createdAt: 'desc' },
          take: 800,
        }),
        this.prisma.userPreference.findUnique({ where: { userId } }),
      ]);

    const genres: Record<string, number> = {};
    const countries: Record<string, number> = {};
    const languages: Record<string, number> = {};
    const categories: Record<string, number> = {};
    const artists: Record<string, ArtistAffinityEntry> = {};
    const skipPenaltyArtists: Record<string, number> = {};
    const skipPenaltyVideos: Record<string, number> = {};

    const addWeight = (map: Record<string, number>, key: string | null | undefined, weight: number) => {
      if (!key) return;
      const clean = key.trim();
      if (!clean) return;
      map[clean] = Number(((map[clean] || 0) + weight).toFixed(2));
    };

    const touchArtist = (
      artistName: string | null | undefined,
      channelId: string | null | undefined,
      delta: { score: number; plays?: number; likes?: number; skips?: number; at?: Date },
    ) => {
      if (!artistName) return;
      const key = artistName.trim().toLowerCase();
      if (!key) return;
      const atIso = (delta.at || new Date()).toISOString();
      const existing = artists[key];
      if (!existing) {
        artists[key] = {
          name: artistName.trim(),
          channelId: channelId || null,
          score: Number(delta.score.toFixed(2)),
          plays: delta.plays || 0,
          likes: delta.likes || 0,
          skips: delta.skips || 0,
          discoveredAt: atIso,
        };
      } else {
        existing.score = Number((existing.score + delta.score).toFixed(2));
        existing.plays += delta.plays || 0;
        existing.likes += delta.likes || 0;
        existing.skips += delta.skips || 0;
        if (!existing.channelId && channelId) existing.channelId = channelId;
        if (atIso < existing.discoveredAt) existing.discoveredAt = atIso;
      }
    };

    // 1. Explicit Preferences
    for (const g of prefs?.favoriteGenres || []) {
      addWeight(genres, g, 5);
    }
    if (prefs?.countryCode) {
      addWeight(countries, prefs.countryCode.toUpperCase(), 3);
    }
    for (const lang of prefs?.preferredLanguages || []) {
      addWeight(languages, lang.toLowerCase(), 2);
    }

    // 2. Favorite Songs (high positive taste signal)
    for (const fav of favorites) {
      touchArtist(fav.artistRef, fav.channelId, { score: 6, likes: 1, at: fav.createdAt });
      addWeight(genres, fav.genre, 6);
      addWeight(countries, fav.countryCode?.toUpperCase(), 5);
      addWeight(languages, fav.language?.toLowerCase(), 5);
    }

    // 3. Favorite Artists
    for (const fa of favoriteArtists) {
      touchArtist(fa.artistName, fa.channelId, { score: 8, likes: 1, at: fa.createdAt });
      addWeight(countries, fa.countryCode?.toUpperCase(), 4);
      for (const g of fa.genres) addWeight(genres, g, 4);
    }

    // 4. User Playlists
    for (const pl of playlists) {
      for (const item of pl.items) {
        touchArtist(item.artistRef, item.channelId, { score: 3, at: item.addedAt });
        addWeight(genres, item.genre, 3);
        addWeight(countries, item.countryCode?.toUpperCase(), 2.5);
        addWeight(languages, item.language?.toLowerCase(), 2.5);
      }
    }

    // 5. Listening History (with recency decay + replay detection + skip tracking)
    const videoPlayCounts = new Map<string, number>();
    let totalPlays = 0;
    let totalSkips = 0;
    let totalReplays = 0;
    const nowMs = Date.now();

    for (const h of history) {
      totalPlays++;
      const prevCount = videoPlayCounts.get(h.videoId) || 0;
      videoPlayCounts.set(h.videoId, prevCount + 1);
      const isReplay = prevCount >= 1;
      if (isReplay) totalReplays++;

      const ageDays = Math.max(0, (nowMs - h.playedAt.getTime()) / (1000 * 60 * 60 * 24));
      const recencyMultiplier = Math.max(0.35, 1 - ageDays / 45);

      if (h.skipped) {
        totalSkips++;
        const earlySkip = (h.skipPositionSec ?? 0) < 30;
        const penalty = earlySkip ? 3.5 : 1.5;
        addWeight(skipPenaltyVideos, h.videoId, penalty);
        if (h.artistRef) {
          addWeight(skipPenaltyArtists, h.artistRef.trim().toLowerCase(), penalty * 0.6);
        }
        touchArtist(h.artistRef, h.channelId, {
          score: -penalty * 0.5,
          plays: 1,
          skips: 1,
          at: h.playedAt,
        });
      } else {
        const base = (h.completed ? 3.5 : 1.5) + (isReplay ? 2.5 : 0);
        const w = base * recencyMultiplier;
        touchArtist(h.artistRef, h.channelId, { score: w, plays: 1, at: h.playedAt });
        addWeight(genres, h.genre, w);
        addWeight(countries, h.countryCode?.toUpperCase(), w * 0.8);
        addWeight(languages, h.language?.toLowerCase(), w * 0.8);
        addWeight(categories, h.category, w * 0.9);
      }
    }

    // 6. Explicit Playback Interactions (REPLAY, SKIP, DISLIKE)
    for (const ev of interactions) {
      if (ev.eventType === PlaybackEventType.DISLIKE) {
        addWeight(skipPenaltyVideos, ev.videoId, 6);
        if (ev.artistRef) {
          addWeight(skipPenaltyArtists, ev.artistRef.trim().toLowerCase(), 3);
        }
      } else if (ev.eventType === PlaybackEventType.REPLAY) {
        touchArtist(ev.artistRef, ev.channelId, { score: 4, at: ev.createdAt });
        addWeight(genres, ev.genre, 3.5);
      }
    }

    const profile = await this.prisma.userTasteProfile.upsert({
      where: { userId },
      update: {
        topGenres: genres as Prisma.InputJsonValue,
        topArtists: artists as unknown as Prisma.InputJsonValue,
        topCountries: countries as Prisma.InputJsonValue,
        topLanguages: languages as Prisma.InputJsonValue,
        topCategories: categories as Prisma.InputJsonValue,
        skipPenaltyArtists: skipPenaltyArtists as Prisma.InputJsonValue,
        skipPenaltyVideos: skipPenaltyVideos as Prisma.InputJsonValue,
        totalPlays,
        totalSkips,
        totalReplays,
        lastComputedAt: new Date(),
      },
      create: {
        userId,
        topGenres: genres as Prisma.InputJsonValue,
        topArtists: artists as unknown as Prisma.InputJsonValue,
        topCountries: countries as Prisma.InputJsonValue,
        topLanguages: languages as Prisma.InputJsonValue,
        topCategories: categories as Prisma.InputJsonValue,
        skipPenaltyArtists: skipPenaltyArtists as Prisma.InputJsonValue,
        skipPenaltyVideos: skipPenaltyVideos as Prisma.InputJsonValue,
        totalPlays,
        totalSkips,
        totalReplays,
        lastComputedAt: new Date(),
      },
    });

    return profile;
  }

  async getTasteProfile(userId: string) {
    const { value } = await this.cache.getOrSet({
      key: UserCacheKeys.tasteProfile(userId),
      namespace: 'user',
      ttlSeconds: CACHE_TTL.USER_TASTE_PROFILE,
      loader: async () => this.computeFullTasteResponse(userId),
    });
    return value;
  }

  private async computeFullTasteResponse(userId: string) {
    const profile = await this.recomputeTasteProfile(userId);
    const history = await this.prisma.recentlyPlayed.findMany({
      where: { userId },
      orderBy: { playedAt: 'desc' },
      take: 500,
    });

    const topGenresMap = (profile.topGenres || {}) as Record<string, number>;
    const topCountriesMap = (profile.topCountries || {}) as Record<string, number>;
    const topLanguagesMap = (profile.topLanguages || {}) as Record<string, number>;
    const topArtistsMap = (profile.topArtists || {}) as unknown as Record<string, ArtistAffinityEntry>;

    const normalizeRank = (map: Record<string, number>, labels?: Record<string, string>) => {
      const entries = Object.entries(map)
        .filter(([, v]) => v > 0)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10);
      const total = entries.reduce((acc, [, v]) => acc + v, 0) || 1;
      return entries.map(([key, score]) => ({
        code: key,
        name: labels?.[key] || key,
        score: Number(score.toFixed(1)),
        percentage: Math.round((score / total) * 100),
      }));
    };

    const favoriteArtists = Object.values(topArtistsMap)
      .filter((a) => a.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 12);

    const recentlyDiscoveredArtists = Object.values(topArtistsMap)
      .filter((a) => a.plays > 0)
      .sort((a, b) => b.discoveredAt.localeCompare(a.discoveredAt))
      .slice(0, 8);

    // Most Played Songs strictly from TUNIFY listening history
    const songMap = new Map<
      string,
      {
        videoId: string;
        title: string;
        artist: string;
        channelId: string | null;
        thumbnailUrl: string | null;
        durationSec: number;
        genre: string | null;
        plays: number;
        completedCount: number;
        lastPlayedAt: string;
      }
    >();

    const dailyMap = new Map<string, { date: string; plays: number; minutes: number; skips: number }>();
    const hourBuckets = Array(24).fill(0) as number[];
    const today = new Date();
    for (let d = 13; d >= 0; d--) {
      const key = new Date(today.getTime() - d * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      dailyMap.set(key, { date: key, plays: 0, minutes: 0, skips: 0 });
    }

    let totalSeconds = 0;
    let completedPlays = 0;

    for (const h of history) {
      const secs = h.durationPlayed || h.durationSec || 0;
      totalSeconds += secs;
      if (h.completed) completedPlays++;

      const existing = songMap.get(h.videoId);
      if (existing) {
        existing.plays++;
        if (h.completed) existing.completedCount++;
      } else {
        songMap.set(h.videoId, {
          videoId: h.videoId,
          title: h.titleRef,
          artist: h.artistRef,
          channelId: h.channelId,
          thumbnailUrl: h.thumbnailUrl,
          durationSec: h.durationSec,
          genre: h.genre,
          plays: 1,
          completedCount: h.completed ? 1 : 0,
          lastPlayedAt: h.playedAt.toISOString(),
        });
      }

      const dayKey = h.playedAt.toISOString().slice(0, 10);
      const dayEntry = dailyMap.get(dayKey);
      if (dayEntry) {
        dayEntry.plays++;
        dayEntry.minutes = Math.round((dayEntry.minutes * 60 + secs) / 60);
        if (h.skipped) dayEntry.skips++;
      }
      hourBuckets[h.playedAt.getHours()]++;
    }

    let peakHour = 21;
    let peakVal = -1;
    hourBuckets.forEach((v, i) => {
      if (v > peakVal) {
        peakVal = v;
        peakHour = i;
      }
    });

    const mostPlayedSongs = Array.from(songMap.values())
      .sort((a, b) => b.plays - a.plays)
      .slice(0, 12);

    return {
      summary: {
        totalPlays: profile.totalPlays,
        completedPlays,
        totalSkips: profile.totalSkips,
        totalReplays: profile.totalReplays,
        totalListeningMinutes: Math.round(totalSeconds / 60),
        totalListeningHours: Number((totalSeconds / 3600).toFixed(1)),
        uniqueSongs: songMap.size,
        uniqueArtists: Object.keys(topArtistsMap).length,
        completionRate:
          profile.totalPlays > 0
            ? Math.round(((profile.totalPlays - profile.totalSkips) / profile.totalPlays) * 100)
            : 100,
        peakListeningHour: peakHour,
      },
      topGenres: normalizeRank(topGenresMap),
      favoriteArtists,
      favoriteCountries: normalizeRank(topCountriesMap, COUNTRY_LABELS),
      favoriteLanguages: normalizeRank(topLanguagesMap, LANGUAGE_LABELS),
      mostPlayedSongs,
      recentlyDiscoveredArtists,
      listeningTrends: {
        daily: Array.from(dailyMap.values()),
        hourly: hourBuckets.map((plays, hour) => ({ hour, plays })),
      },
      lastComputedAt: profile.lastComputedAt,
      dataNotice:
        'All Taste Profile statistics are calculated solely from your TUNIFY interactions — never YouTube view counts.',
    };
  }

  /**
   * Lets the user completely reset/delete their listening history and personal taste data.
   */
  async resetPersonalData(userId: string) {
    await this.prisma.$transaction([
      this.prisma.recentlyPlayed.deleteMany({ where: { userId } }),
      this.prisma.playbackInteraction.deleteMany({ where: { userId } }),
      this.prisma.recommendationFeedback.deleteMany({ where: { userId } }),
      this.prisma.searchHistory.deleteMany({ where: { userId } }),
      this.prisma.userTasteProfile.deleteMany({ where: { userId } }),
    ]);

    await this.invalidator.onTasteProfileReset(userId);

    return {
      reset: true,
      message: 'Your listening history, search history, and Taste Profile have been cleared.',
    };
  }
}
