import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { TRACK_INCLUDE } from '../library/library.service';

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getUserAnalytics(userId: string) {
    const history = await this.prisma.listeningHistory.findMany({
      where: { userId },
      orderBy: { playedAt: 'desc' },
      take: 1000,
      include: {
        track: { include: TRACK_INCLUDE },
      },
    });

    const totalPlays = history.length;
    const totalSeconds = history.reduce((acc, h) => acc + (h.durationPlayed || h.track.duration || 0), 0);
    const completedPlays = history.filter((h) => h.completed).length;

    // Top artists aggregation
    const artistMap = new Map<
      string,
      { artist: (typeof history)[number]['track']['artist']; plays: number; totalSeconds: number }
    >();
    // Top tracks aggregation
    const trackMap = new Map<
      string,
      { track: (typeof history)[number]['track']; plays: number; totalSeconds: number }
    >();
    // Genre breakdown
    const genreMap = new Map<string, { id: string; name: string; color: string; plays: number }>();
    // Daily activity (last 14 days)
    const dailyMap = new Map<string, { date: string; plays: number; minutes: number }>();
    // Monthly stats (last 6 months)
    const monthlyMap = new Map<string, { month: string; plays: number; minutes: number }>();
    // Hourly distribution
    const hourBuckets = Array(24).fill(0) as number[];

    let energySum = 0;
    let valenceSum = 0;
    let acousticSum = 0;
    let bpmSum = 0;
    let featureCount = 0;

    // Initialize last 14 days
    const today = new Date();
    for (let d = 13; d >= 0; d--) {
      const dt = new Date(today.getTime() - d * 24 * 60 * 60 * 1000);
      const key = dt.toISOString().slice(0, 10);
      dailyMap.set(key, { date: key, plays: 0, minutes: 0 });
    }

    for (const h of history) {
      const secs = h.durationPlayed || h.track.duration || 0;

      const aEntry = artistMap.get(h.track.artistId);
      if (aEntry) {
        aEntry.plays++;
        aEntry.totalSeconds += secs;
      } else {
        artistMap.set(h.track.artistId, {
          artist: h.track.artist,
          plays: 1,
          totalSeconds: secs,
        });
      }

      const tEntry = trackMap.get(h.trackId);
      if (tEntry) {
        tEntry.plays++;
        tEntry.totalSeconds += secs;
      } else {
        trackMap.set(h.trackId, {
          track: h.track,
          plays: 1,
          totalSeconds: secs,
        });
      }

      for (const tg of h.track.genres) {
        const gEntry = genreMap.get(tg.genre.id);
        if (gEntry) {
          gEntry.plays++;
        } else {
          genreMap.set(tg.genre.id, {
            id: tg.genre.id,
            name: tg.genre.name,
            color: tg.genre.color,
            plays: 1,
          });
        }
      }

      const dayKey = h.playedAt.toISOString().slice(0, 10);
      if (dailyMap.has(dayKey)) {
        const entry = dailyMap.get(dayKey)!;
        entry.plays++;
        entry.minutes = Math.round((entry.minutes * 60 + secs) / 60);
      }

      const monthKey = h.playedAt.toISOString().slice(0, 7);
      const mEntry = monthlyMap.get(monthKey) || { month: monthKey, plays: 0, minutes: 0 };
      mEntry.plays++;
      mEntry.minutes = Math.round((mEntry.minutes * 60 + secs) / 60);
      monthlyMap.set(monthKey, mEntry);

      hourBuckets[h.playedAt.getHours()]++;

      if (h.track.energy !== null && h.track.valence !== null) {
        energySum += h.track.energy;
        valenceSum += h.track.valence;
        acousticSum += h.track.acousticness ?? 0.5;
        bpmSum += h.track.bpm ?? 110;
        featureCount++;
      }
    }

    const totalGenreHits = Array.from(genreMap.values()).reduce((s, g) => s + g.plays, 0) || 1;
    const favoriteGenres = Array.from(genreMap.values())
      .sort((a, b) => b.plays - a.plays)
      .slice(0, 8)
      .map((g) => ({
        ...g,
        percentage: Math.round((g.plays / totalGenreHits) * 100),
      }));

    let peakHour = 21;
    let peakCount = -1;
    hourBuckets.forEach((c, idx) => {
      if (c > peakCount) {
        peakCount = c;
        peakHour = idx;
      }
    });

    const uniqueArtistsCount = artistMap.size;
    const uniqueTracksCount = trackMap.size;
    const diversityScore =
      totalPlays > 0 ? Math.min(100, Math.round((uniqueArtistsCount / Math.max(1, totalPlays)) * 140)) : 0;

    return {
      summary: {
        totalPlays,
        completedPlays,
        totalListeningSeconds: totalSeconds,
        totalListeningMinutes: Math.round(totalSeconds / 60),
        totalListeningHours: Number((totalSeconds / 3600).toFixed(1)),
        uniqueArtists: uniqueArtistsCount,
        uniqueTracks: uniqueTracksCount,
      },
      topArtists: Array.from(artistMap.values())
        .sort((a, b) => b.plays - a.plays)
        .slice(0, 10),
      topTracks: Array.from(trackMap.values())
        .sort((a, b) => b.plays - a.plays)
        .slice(0, 10),
      favoriteGenres,
      dailyActivity: Array.from(dailyMap.values()),
      monthlyStats: Array.from(monthlyMap.values()).sort((a, b) =>
        a.month.localeCompare(b.month),
      ),
      tasteProfile: {
        energy: featureCount ? Number((energySum / featureCount).toFixed(2)) : 0.55,
        valence: featureCount ? Number((valenceSum / featureCount).toFixed(2)) : 0.55,
        acousticness: featureCount ? Number((acousticSum / featureCount).toFixed(2)) : 0.45,
        averageBpm: featureCount ? Math.round(bpmSum / featureCount) : 108,
        diversityScore,
        peakListeningHour: peakHour,
        vibeLabel:
          featureCount === 0
            ? 'Explorer'
            : energySum / featureCount > 0.65
              ? 'High-Energy Nocturnal'
              : acousticSum / featureCount > 0.6
                ? 'Warm Acoustic Connoisseur'
                : 'Atmospheric Deep Listener',
      },
    };
  }
}
