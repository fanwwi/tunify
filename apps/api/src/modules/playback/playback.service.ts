import { Injectable } from '@nestjs/common';
import { PlaybackEventType, Prisma, VideoContentType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CacheService } from '../../cache/cache.service';
import { CacheInvalidatorService } from '../../cache/cache-invalidator.service';
import { CACHE_TTL, UserCacheKeys } from '../../cache/cache.constants';
import { TasteService } from '../taste/taste.service';

@Injectable()
export class PlaybackService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly taste: TasteService,
    private readonly cache: CacheService,
    private readonly invalidator: CacheInvalidatorService,
  ) {}

  async recordEvent(
    userId: string | undefined,
    dto: {
      videoId: string;
      eventType: PlaybackEventType;
      positionMs?: number;
      durationMs?: number;
      durationPlayed?: number;
      title?: string;
      artist?: string;
      channelId?: string;
      channelTitle?: string;
      thumbnailUrl?: string;
      durationSec?: number;
      genre?: string;
      countryCode?: string;
      language?: string;
      category?: string;
      contentType?: VideoContentType;
      contextType?: string;
      contextId?: string;
      smartShuffleMode?: string;
      sessionId?: string;
      metadata?: Record<string, unknown>;
    },
  ) {
    await this.prisma.playbackInteraction.create({
      data: {
        userId: userId ?? null,
        videoId: dto.videoId,
        eventType: dto.eventType,
        positionMs: dto.positionMs ?? 0,
        durationMs: dto.durationMs ?? (dto.durationSec ? dto.durationSec * 1000 : 0),
        titleRef: dto.title ?? null,
        artistRef: dto.artist ?? null,
        channelId: dto.channelId ?? null,
        genre: dto.genre ?? null,
        countryCode: dto.countryCode ?? null,
        language: dto.language ?? null,
        category: dto.category ?? null,
        smartShuffleMode: dto.smartShuffleMode ?? null,
        sessionId: dto.sessionId ?? null,
        metadata: (dto.metadata as Prisma.InputJsonValue) ?? undefined,
      },
    });

    if (userId) {
      if (dto.eventType === PlaybackEventType.PLAY || dto.eventType === PlaybackEventType.REPLAY) {
        await this.prisma.recentlyPlayed.create({
          data: {
            userId,
            videoId: dto.videoId,
            titleRef: dto.title || 'YouTube Track',
            artistRef: dto.artist || 'Unknown Artist',
            channelId: dto.channelId ?? null,
            channelTitle: dto.channelTitle ?? null,
            thumbnailUrl:
              dto.thumbnailUrl || `https://i.ytimg.com/vi/${dto.videoId}/hqdefault.jpg`,
            durationSec: dto.durationSec ?? 0,
            durationPlayed: dto.durationPlayed ?? 0,
            completed: false,
            skipped: false,
            genre: dto.genre ?? null,
            countryCode: dto.countryCode ?? null,
            language: dto.language ?? null,
            category: dto.category ?? null,
            contentType: dto.contentType ?? VideoContentType.OTHER,
            contextType: dto.contextType ?? 'player',
            contextId: dto.contextId ?? null,
          },
        });
      } else if (dto.eventType === PlaybackEventType.COMPLETE) {
        const latest = await this.prisma.recentlyPlayed.findFirst({
          where: { userId, videoId: dto.videoId },
          orderBy: { playedAt: 'desc' },
        });
        if (latest && Date.now() - latest.playedAt.getTime() < 25 * 60 * 1000) {
          await this.prisma.recentlyPlayed.update({
            where: { id: latest.id },
            data: {
              durationPlayed: dto.durationPlayed ?? latest.durationSec,
              completed: true,
              skipped: false,
            },
          });
        }
      } else if (dto.eventType === PlaybackEventType.SKIP) {
        const latest = await this.prisma.recentlyPlayed.findFirst({
          where: { userId, videoId: dto.videoId },
          orderBy: { playedAt: 'desc' },
        });
        const skipSec = Math.round((dto.positionMs ?? 0) / 1000);
        if (latest && Date.now() - latest.playedAt.getTime() < 25 * 60 * 1000) {
          await this.prisma.recentlyPlayed.update({
            where: { id: latest.id },
            data: {
              skipped: true,
              skipPositionSec: skipSec,
              durationPlayed: skipSec,
            },
          });
        }
      }

      const meaningfulForTaste =
        dto.eventType === PlaybackEventType.PLAY ||
        dto.eventType === PlaybackEventType.COMPLETE ||
        dto.eventType === PlaybackEventType.SKIP ||
        dto.eventType === PlaybackEventType.REPLAY ||
        dto.eventType === PlaybackEventType.DISLIKE;

      await this.invalidator.onPlaybackRecorded(userId, meaningfulForTaste);

      if (
        dto.eventType === PlaybackEventType.COMPLETE ||
        dto.eventType === PlaybackEventType.SKIP ||
        dto.eventType === PlaybackEventType.REPLAY
      ) {
        this.taste.recomputeTasteProfile(userId).catch(() => {});
      }
    }

    return { ok: true };
  }

  async savePlaybackState(
    userId: string,
    state: {
      lastVideoId?: string | null;
      lastPositionSec?: number;
      volume?: number;
      repeatMode?: string;
      shuffle?: boolean;
      smartShuffleMode?: string;
    },
  ) {
    const updated = await this.prisma.userPreference.upsert({
      where: { userId },
      update: {
        lastVideoId: state.lastVideoId ?? undefined,
        lastPositionSec: state.lastPositionSec ?? undefined,
        volume: state.volume ?? undefined,
        repeatMode: state.repeatMode ?? undefined,
        shuffle: state.shuffle ?? undefined,
        smartShuffleMode: state.smartShuffleMode ?? undefined,
      },
      create: {
        userId,
        lastVideoId: state.lastVideoId ?? null,
        lastPositionSec: state.lastPositionSec ?? 0,
        volume: state.volume ?? 0.8,
        repeatMode: state.repeatMode ?? 'off',
        shuffle: state.shuffle ?? false,
        smartShuffleMode: state.smartShuffleMode ?? 'my_taste',
      },
    });
    await this.invalidator.onPreferencesChanged(userId);
    return updated;
  }

  async getRecentlyPlayed(userId: string, limit = 30) {
    const { value } = await this.cache.getOrSet({
      key: UserCacheKeys.recentlyPlayed(userId, limit),
      namespace: 'user',
      ttlSeconds: CACHE_TTL.USER_RECENTLY_PLAYED,
      loader: async () => {
        const history = await this.prisma.recentlyPlayed.findMany({
          where: { userId },
          orderBy: { playedAt: 'desc' },
          take: limit * 2,
        });

        const toSong = (h: (typeof history)[number]) => ({
          videoId: h.videoId,
          title: h.titleRef,
          rawTitle: h.titleRef,
          artist: h.artistRef,
          channelId: h.channelId || '',
          channelTitle: h.channelTitle || h.artistRef,
          thumbnailUrl: h.thumbnailUrl || `https://i.ytimg.com/vi/${h.videoId}/hqdefault.jpg`,
          durationSec: h.durationSec,
          publishedAt: h.playedAt.toISOString(),
          contentType: h.contentType,
          contentTypeLabel: h.contentType.replace(/_/g, ' '),
          verifiedOfficial:
            h.contentType === VideoContentType.OFFICIAL_MUSIC_VIDEO ||
            h.contentType === VideoContentType.OFFICIAL_AUDIO,
          availability: 'AVAILABLE' as const,
          embeddable: true,
          youtubeUrl: `https://www.youtube.com/watch?v=${h.videoId}`,
          genre: h.genre,
          countryCode: h.countryCode,
          language: h.language,
          category: h.category,
          metadataFetchedAt: h.playedAt.toISOString(),
          playedAt: h.playedAt.toISOString(),
          durationPlayed: h.durationPlayed,
          completed: h.completed,
          skipped: h.skipped,
        });

        const seen = new Set<string>();
        const uniqueSongs: ReturnType<typeof toSong>[] = [];
        for (const h of history) {
          if (!seen.has(h.videoId)) {
            seen.add(h.videoId);
            uniqueSongs.push(toSong(h));
          }
          if (uniqueSongs.length >= limit) break;
        }

        return {
          uniqueSongs,
          history: history.slice(0, limit).map((h) => ({
            id: h.id,
            playedAt: h.playedAt,
            durationPlayed: h.durationPlayed,
            completed: h.completed,
            skipped: h.skipped,
            contextType: h.contextType,
            song: toSong(h),
          })),
        };
      },
    });
    return value;
  }

  async clearHistory(userId: string) {
    await this.prisma.recentlyPlayed.deleteMany({ where: { userId } });
    await this.invalidator.onPlaybackRecorded(userId, true);
    return { cleared: true };
  }
}
