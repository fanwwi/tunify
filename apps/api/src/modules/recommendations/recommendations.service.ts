import { Injectable, NotFoundException } from '@nestjs/common';
import { ContentStatus, RecommendationFeedback } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { TRACK_INCLUDE } from '../library/library.service';

interface TasteProfile {
  genreWeights: Map<string, number>;
  artistWeights: Map<string, number>;
  avgEnergy: number;
  avgValence: number;
  avgAcousticness: number;
  avgBpm: number;
  hasFeatures: boolean;
  dismissedTrackIds: Set<string>;
  recentTrackIds: Set<string>;
  likedTrackIds: Set<string>;
}

/**
 * Modular Hybrid Recommendation Engine (hybrid_v1)
 * Designed with clean scoring interfaces so an ML embedding service can plug in later.
 */
@Injectable()
export class RecommendationsService {
  constructor(private readonly prisma: PrismaService) {}

  private async buildUserTasteProfile(userId: string): Promise<TasteProfile> {
    const [history, likes, follows, prefs, feedbackRows] = await Promise.all([
      this.prisma.listeningHistory.findMany({
        where: { userId },
        orderBy: { playedAt: 'desc' },
        take: 150,
        include: {
          track: {
            include: { genres: true },
          },
        },
      }),
      this.prisma.likedTrack.findMany({
        where: { userId },
        include: {
          track: {
            include: { genres: true },
          },
        },
      }),
      this.prisma.artistFollower.findMany({ where: { userId } }),
      this.prisma.userPreference.findUnique({ where: { userId } }),
      this.prisma.recommendation.findMany({
        where: { userId, feedback: { not: RecommendationFeedback.NONE } },
      }),
    ]);

    const genreWeights = new Map<string, number>();
    const artistWeights = new Map<string, number>();
    const recentTrackIds = new Set<string>();
    const likedTrackIds = new Set<string>();
    const dismissedTrackIds = new Set<string>();

    let energySum = 0;
    let valenceSum = 0;
    let acousticSum = 0;
    let bpmSum = 0;
    let featureWeightSum = 0;

    const addWeight = (map: Map<string, number>, key: string, w: number) => {
      map.set(key, (map.get(key) || 0) + w);
    };

    // 1. Explicit preferences
    for (const gId of prefs?.favoriteGenreIds ?? []) addWeight(genreWeights, gId, 3.0);
    for (const aId of prefs?.favoriteArtistIds ?? []) addWeight(artistWeights, aId, 2.5);
    for (const f of follows) addWeight(artistWeights, f.artistId, 4.0);

    // 2. Liked tracks (strong signal)
    for (const l of likes) {
      likedTrackIds.add(l.trackId);
      addWeight(artistWeights, l.track.artistId, 3.0);
      for (const tg of l.track.genres) addWeight(genreWeights, tg.genreId, 2.5);
      if (l.track.energy !== null && l.track.valence !== null) {
        energySum += l.track.energy * 3;
        valenceSum += l.track.valence * 3;
        acousticSum += (l.track.acousticness ?? 0.5) * 3;
        bpmSum += (l.track.bpm ?? 110) * 3;
        featureWeightSum += 3;
      }
    }

    // 3. Listening history (recency-decayed + completion bonus)
    const now = Date.now();
    for (const h of history) {
      const ageDays = Math.max(0, (now - h.playedAt.getTime()) / (24 * 60 * 60 * 1000));
      const recency = Math.exp(-ageDays / 14);
      const weight = recency * (h.completed ? 1.8 : 0.7);
      if (ageDays < 2) recentTrackIds.add(h.trackId);

      addWeight(artistWeights, h.track.artistId, weight);
      for (const tg of h.track.genres) addWeight(genreWeights, tg.genreId, weight);

      if (h.track.energy !== null && h.track.valence !== null) {
        energySum += h.track.energy * weight;
        valenceSum += h.track.valence * weight;
        acousticSum += (h.track.acousticness ?? 0.5) * weight;
        bpmSum += (h.track.bpm ?? 110) * weight;
        featureWeightSum += weight;
      }
    }

    // 4. Past recommendation feedback
    for (const fb of feedbackRows) {
      if (fb.feedback === RecommendationFeedback.DISMISSED) {
        dismissedTrackIds.add(fb.trackId);
      }
    }

    return {
      genreWeights,
      artistWeights,
      avgEnergy: featureWeightSum ? energySum / featureWeightSum : 0.55,
      avgValence: featureWeightSum ? valenceSum / featureWeightSum : 0.55,
      avgAcousticness: featureWeightSum ? acousticSum / featureWeightSum : 0.45,
      avgBpm: featureWeightSum ? bpmSum / featureWeightSum : 112,
      hasFeatures: featureWeightSum > 0,
      dismissedTrackIds,
      recentTrackIds,
      likedTrackIds,
    };
  }

  private normalizeMap(map: Map<string, number>): Map<string, number> {
    let maxVal = 0;
    for (const v of map.values()) if (v > maxVal) maxVal = v;
    const out = new Map<string, number>();
    if (maxVal <= 0) return out;
    for (const [k, v] of map.entries()) out.set(k, v / maxVal);
    return out;
  }

  private featureSimilarity(
    track: { energy: number | null; valence: number | null; acousticness: number | null; bpm: number | null },
    target: { energy: number; valence: number; acousticness: number; bpm: number },
  ): number {
    const eDiff = Math.abs((track.energy ?? 0.5) - target.energy);
    const vDiff = Math.abs((track.valence ?? 0.5) - target.valence);
    const aDiff = Math.abs((track.acousticness ?? 0.5) - target.acousticness);
    const bpmDiff = Math.min(1, Math.abs((track.bpm ?? 110) - target.bpm) / 80);
    const dist = (eDiff + vDiff + aDiff + bpmDiff) / 4;
    return Math.max(0, 1 - dist);
  }

  async getPersonalizedRecommendations(userId: string, limit = 20, persist = true) {
    const taste = await this.buildUserTasteProfile(userId);
    const normGenres = this.normalizeMap(taste.genreWeights);
    const normArtists = this.normalizeMap(taste.artistWeights);

    const candidates = await this.prisma.track.findMany({
      where: {
        status: ContentStatus.PUBLISHED,
        playbackAvailability: { in: ['FULL_TRACK', 'FULL_STREAM', 'PREVIEW_ONLY'] },
      },
      include: TRACK_INCLUDE,
      orderBy: [{ popularity: 'desc' }, { playCount: 'desc' }],
      take: 350,
    });

    const maxPlayCount = Math.max(1, ...candidates.map((c) => c.playCount));

    const scored = candidates
      .filter((t) => !taste.dismissedTrackIds.has(t.id))
      .map((track) => {
        // Genre affinity (35%)
        let genreScore = 0;
        let matchedGenreName = '';
        for (const tg of track.genres) {
          const w = normGenres.get(tg.genreId) || 0;
          if (w > genreScore) {
            genreScore = w;
            matchedGenreName = tg.genre.name;
          }
        }

        // Artist affinity (25%)
        const artistScore = normArtists.get(track.artistId) || 0;

        // Feature similarity (20%)
        const featScore = taste.hasFeatures
          ? this.featureSimilarity(track, {
              energy: taste.avgEnergy,
              valence: taste.avgValence,
              acousticness: taste.avgAcousticness,
              bpm: taste.avgBpm,
            })
          : 0.5;

        // Popularity log-normalized (15%)
        const popScore = Math.log10(track.playCount + 10) / Math.log10(maxPlayCount + 10);

        // Novelty bonus for undiscovered tracks (5%)
        const novelty = taste.recentTrackIds.has(track.id)
          ? 0.0
          : taste.likedTrackIds.has(track.id)
            ? 0.3
            : 1.0;

        const score = Number(
          (
            genreScore * 0.35 +
            artistScore * 0.25 +
            featScore * 0.2 +
            popScore * 0.15 +
            novelty * 0.05
          ).toFixed(4),
        );

        let reason = 'Trending across SONORA';
        if (artistScore > 0.5) {
          reason = `Because you listen to ${track.artist.name}`;
        } else if (genreScore > 0.45 && matchedGenreName) {
          reason = `Matches your ${matchedGenreName} taste`;
        } else if (featScore > 0.78 && taste.hasFeatures) {
          reason = 'Matches your sonic mood & tempo';
        }

        return { track, score, reason };
      })
      .sort((a, b) => b.score - a.score);

    // Diversity cap: max 2 tracks per artist in top feed
    const artistCounter = new Map<string, number>();
    const diversified = [];
    for (const entry of scored) {
      const count = artistCounter.get(entry.track.artistId) || 0;
      if (count >= 2) continue;
      artistCounter.set(entry.track.artistId, count + 1);
      diversified.push(entry);
      if (diversified.length >= limit) break;
    }

    if (persist && diversified.length > 0) {
      await Promise.all(
        diversified.slice(0, 15).map((item) =>
          this.prisma.recommendation.upsert({
            where: {
              userId_trackId_algorithm: {
                userId,
                trackId: item.track.id,
                algorithm: 'hybrid_v1',
              },
            },
            update: { score: item.score, reason: item.reason },
            create: {
              userId,
              trackId: item.track.id,
              score: item.score,
              reason: item.reason,
              algorithm: 'hybrid_v1',
            },
          }),
        ),
      );
    }

    return diversified.map((d) => ({
      ...d.track,
      recommendationScore: d.score,
      recommendationReason: d.reason,
    }));
  }

  async getSimilarTracks(trackId: string, limit = 10) {
    const seed = await this.prisma.track.findUnique({
      where: { id: trackId },
      include: { genres: true },
    });
    if (!seed) throw new NotFoundException('Track not found');

    const seedGenreIds = new Set(seed.genres.map((g) => g.genreId));

    const candidates = await this.prisma.track.findMany({
      where: {
        status: ContentStatus.PUBLISHED,
        id: { not: trackId },
      },
      include: TRACK_INCLUDE,
      take: 250,
    });

    const scored = candidates
      .map((t) => {
        const sharedGenres = t.genres.filter((g) => seedGenreIds.has(g.genreId)).length;
        const genreOverlap =
          seedGenreIds.size > 0 ? sharedGenres / Math.max(seedGenreIds.size, t.genres.length, 1) : 0;
        const sameArtist = t.artistId === seed.artistId ? 0.25 : 0;
        const featSim = this.featureSimilarity(t, {
          energy: seed.energy ?? 0.5,
          valence: seed.valence ?? 0.5,
          acousticness: seed.acousticness ?? 0.5,
          bpm: seed.bpm ?? 110,
        });
        const score = genreOverlap * 0.45 + featSim * 0.3 + sameArtist;
        return { track: t, score };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);

    return scored.map((s) => ({
      ...s.track,
      similarityScore: Number(s.score.toFixed(3)),
    }));
  }

  async getDailyMixes(userId?: string) {
    const genres = await this.prisma.genre.findMany({
      include: {
        tracks: {
          where: { track: { status: ContentStatus.PUBLISHED } },
          take: 25,
          include: { track: { include: TRACK_INCLUDE } },
        },
      },
    });

    let preferredGenreIds: string[] = [];
    if (userId) {
      const taste = await this.buildUserTasteProfile(userId);
      preferredGenreIds = Array.from(taste.genreWeights.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([gId]) => gId);
    }

    const sortedGenres = [...genres]
      .filter((g) => g.tracks.length >= 4)
      .sort((a, b) => {
        const ai = preferredGenreIds.indexOf(a.id);
        const bi = preferredGenreIds.indexOf(b.id);
        if (ai !== -1 && bi !== -1) return ai - bi;
        if (ai !== -1) return -1;
        if (bi !== -1) return 1;
        return b.tracks.length - a.tracks.length;
      })
      .slice(0, 4);

    return sortedGenres.map((g, idx) => {
      const tracks = g.tracks
        .map((tg) => tg.track)
        .sort((a, b) => b.playCount - a.playCount)
        .slice(0, 12);
      const featuredArtists = Array.from(new Set(tracks.map((t) => t.artist.name))).slice(0, 3);
      return {
        id: `daily-mix-${idx + 1}-${g.slug}`,
        title: `Daily Mix ${idx + 1}`,
        subtitle: `${g.name} • ${featuredArtists.join(', ')}`,
        genre: { id: g.id, name: g.name, slug: g.slug, color: g.color },
        coverUrl: tracks[0]?.coverUrl || null,
        trackCount: tracks.length,
        tracks,
      };
    });
  }

  async getDiscoverWeekly(userId: string) {
    const recs = await this.getPersonalizedRecommendations(userId, 25, true);
    // Prioritize tracks the user hasn't played recently
    const recent = await this.prisma.listeningHistory.findMany({
      where: { userId },
      select: { trackId: true },
      take: 100,
    });
    const playedSet = new Set(recent.map((r) => r.trackId));
    const fresh = recs.filter((t) => !playedSet.has(t.id));
    const tracks = (fresh.length >= 10 ? fresh : recs).slice(0, 20);

    return {
      title: 'Discover Weekly',
      description:
        'A fresh selection curated by SONORA Hybrid Intelligence from your listening DNA.',
      updatedAt: new Date().toISOString(),
      tracks,
    };
  }

  async getRecommendedArtists(userId?: string, limit = 10) {
    if (!userId) {
      return this.prisma.artist.findMany({
        orderBy: { monthlyListeners: 'desc' },
        take: limit,
        include: { _count: { select: { tracks: true, albums: true, followers: true } } },
      });
    }

    const taste = await this.buildUserTasteProfile(userId);
    const topGenreIds = Array.from(taste.genreWeights.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([id]) => id);

    const artists = await this.prisma.artist.findMany({
      where:
        topGenreIds.length > 0
          ? {
              tracks: {
                some: {
                  status: ContentStatus.PUBLISHED,
                  genres: { some: { genreId: { in: topGenreIds } } },
                },
              },
            }
          : undefined,
      orderBy: { monthlyListeners: 'desc' },
      take: limit,
      include: { _count: { select: { tracks: true, albums: true, followers: true } } },
    });

    return artists;
  }

  async recordFeedback(
    userId: string,
    trackId: string,
    feedback: RecommendationFeedback,
  ) {
    return this.prisma.recommendation.upsert({
      where: {
        userId_trackId_algorithm: {
          userId,
          trackId,
          algorithm: 'hybrid_v1',
        },
      },
      update: { feedback },
      create: {
        userId,
        trackId,
        score: 0.5,
        reason: 'User feedback recorded',
        algorithm: 'hybrid_v1',
        feedback,
      },
    });
  }

  /**
   * Song Radio — generates a continuous 24-track station based on a seed song.
   */
  async getTrackRadio(trackId: string) {
    const seed = await this.prisma.track.findUnique({
      where: { id: trackId },
      include: TRACK_INCLUDE,
    });
    if (!seed) throw new NotFoundException('Track not found');
    const similar = await this.getSimilarTracks(trackId, 24);
    return {
      title: `${seed.title} Radio`,
      seedType: 'track',
      seed,
      tracks: [seed, ...similar],
    };
  }

  /**
   * Artist Radio — generates a 24-track station blending an artist's songs with similar artists.
   */
  async getArtistRadio(artistId: string) {
    const artist = await this.prisma.artist.findUnique({
      where: { id: artistId },
      include: {
        tracks: {
          where: { status: ContentStatus.PUBLISHED },
          orderBy: [{ popularity: 'desc' }, { playCount: 'desc' }],
          take: 8,
          include: TRACK_INCLUDE,
        },
      },
    });
    if (!artist) throw new NotFoundException('Artist not found');

    const genreIds = Array.from(
      new Set(artist.tracks.flatMap((t) => t.genres.map((g) => g.genreId))),
    );
    const peerTracks = genreIds.length
      ? await this.prisma.track.findMany({
          where: {
            status: ContentStatus.PUBLISHED,
            artistId: { not: artist.id },
            genres: { some: { genreId: { in: genreIds } } },
          },
          orderBy: [{ popularity: 'desc' }, { playCount: 'desc' }],
          take: 20,
          include: TRACK_INCLUDE,
        })
      : [];

    // Interleave artist tracks with similar peer tracks
    const mixed = [];
    const maxLen = Math.max(artist.tracks.length, peerTracks.length);
    for (let i = 0; i < maxLen && mixed.length < 24; i++) {
      if (artist.tracks[i]) mixed.push(artist.tracks[i]);
      if (peerTracks[i * 2]) mixed.push(peerTracks[i * 2]);
      if (peerTracks[i * 2 + 1]) mixed.push(peerTracks[i * 2 + 1]);
    }

    return {
      title: `${artist.name} Radio`,
      seedType: 'artist',
      artist: { id: artist.id, name: artist.name, imageUrl: artist.imageUrl },
      tracks: mixed.slice(0, 24),
    };
  }
}
