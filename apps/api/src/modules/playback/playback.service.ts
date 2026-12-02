import { Injectable, NotFoundException } from '@nestjs/common';
import { PlaybackEventType, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { TRACK_INCLUDE } from '../library/library.service';

@Injectable()
export class PlaybackService {
  constructor(private readonly prisma: PrismaService) {}

  async recordEvent(
    userId: string | undefined,
    dto: {
      trackId: string;
      eventType: PlaybackEventType;
      positionMs?: number;
      durationPlayed?: number;
      contextType?: string;
      contextId?: string;
      sessionId?: string;
      metadata?: Record<string, unknown>;
    },
  ) {
    const track = await this.prisma.track.findUnique({ where: { id: dto.trackId } });
    if (!track) throw new NotFoundException('Track not found');

    await this.prisma.playbackEvent.create({
      data: {
        userId: userId ?? null,
        trackId: dto.trackId,
        eventType: dto.eventType,
        positionMs: dto.positionMs ?? 0,
        sessionId: dto.sessionId ?? null,
        metadata: (dto.metadata as Prisma.InputJsonValue) ?? undefined,
      },
    });

    // Increment playCount on PLAY or COMPLETE
    if (dto.eventType === PlaybackEventType.PLAY) {
      await this.prisma.track.update({
        where: { id: dto.trackId },
        data: { playCount: { increment: 1 } },
      });

      if (userId) {
        await this.prisma.listeningHistory.create({
          data: {
            userId,
            trackId: dto.trackId,
            durationPlayed: dto.durationPlayed ?? Math.min(30, track.duration),
            completed: false,
            contextType: dto.contextType ?? 'player',
            contextId: dto.contextId ?? null,
          },
        });
      }
    } else if (dto.eventType === PlaybackEventType.COMPLETE && userId) {
      const latest = await this.prisma.listeningHistory.findFirst({
        where: { userId, trackId: dto.trackId },
        orderBy: { playedAt: 'desc' },
      });

      if (latest && Date.now() - latest.playedAt.getTime() < 20 * 60 * 1000) {
        await this.prisma.listeningHistory.update({
          where: { id: latest.id },
          data: {
            durationPlayed: dto.durationPlayed ?? track.duration,
            completed: true,
          },
        });
      } else {
        await this.prisma.listeningHistory.create({
          data: {
            userId,
            trackId: dto.trackId,
            durationPlayed: dto.durationPlayed ?? track.duration,
            completed: true,
            contextType: dto.contextType ?? 'player',
            contextId: dto.contextId ?? null,
          },
        });
      }
    }

    return { ok: true };
  }

  async savePlaybackState(
    userId: string,
    state: {
      lastTrackId?: string | null;
      lastPositionSec?: number;
      volume?: number;
      repeatMode?: string;
      shuffle?: boolean;
    },
  ) {
    return this.prisma.userPreference.upsert({
      where: { userId },
      update: {
        lastTrackId: state.lastTrackId ?? undefined,
        lastPositionSec: state.lastPositionSec ?? undefined,
        volume: state.volume ?? undefined,
        repeatMode: state.repeatMode ?? undefined,
        shuffle: state.shuffle ?? undefined,
      },
      create: {
        userId,
        lastTrackId: state.lastTrackId ?? null,
        lastPositionSec: state.lastPositionSec ?? 0,
        volume: state.volume ?? 0.8,
        repeatMode: state.repeatMode ?? 'off',
        shuffle: state.shuffle ?? false,
      },
    });
  }

  async getRecentlyPlayed(userId: string, limit = 30) {
    const history = await this.prisma.listeningHistory.findMany({
      where: { userId },
      orderBy: { playedAt: 'desc' },
      take: limit * 2,
      include: { track: { include: TRACK_INCLUDE } },
    });

    // Return both chronological history and deduplicated recent tracks
    const seen = new Set<string>();
    const uniqueTracks = [];
    for (const h of history) {
      if (!seen.has(h.trackId)) {
        seen.add(h.trackId);
        uniqueTracks.push({
          ...h.track,
          playedAt: h.playedAt,
          durationPlayed: h.durationPlayed,
          completed: h.completed,
        });
      }
      if (uniqueTracks.length >= limit) break;
    }

    return {
      uniqueTracks,
      history: history.slice(0, limit).map((h) => ({
        id: h.id,
        playedAt: h.playedAt,
        durationPlayed: h.durationPlayed,
        completed: h.completed,
        contextType: h.contextType,
        track: h.track,
      })),
    };
  }

  async clearHistory(userId: string) {
    await this.prisma.listeningHistory.deleteMany({ where: { userId } });
    return { cleared: true };
  }
}
