import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { RoomParticipantRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { TRACK_INCLUDE } from '../library/library.service';
import { generateRoomCode } from '../../common/utils/slug.util';

@Injectable()
export class RoomsService {
  constructor(private readonly prisma: PrismaService) {}

  computeLivePositionMs(room: {
    isPlaying: boolean;
    playbackPositionMs: number;
    playbackUpdatedAt: Date;
    currentTrack?: { duration: number } | null;
  }): number {
    if (!room.isPlaying) return room.playbackPositionMs;
    const elapsed = Math.max(0, Date.now() - room.playbackUpdatedAt.getTime());
    const live = room.playbackPositionMs + elapsed;
    const maxMs = room.currentTrack ? room.currentTrack.duration * 1000 : live;
    return Math.min(live, maxMs);
  }

  async listPublicRooms() {
    const rooms = await this.prisma.listeningRoom.findMany({
      where: { isActive: true, isPublic: true },
      orderBy: { updatedAt: 'desc' },
      take: 30,
      include: {
        host: {
          select: {
            id: true,
            profile: { select: { username: true, displayName: true, avatarUrl: true } },
          },
        },
        currentTrack: { include: TRACK_INCLUDE },
        _count: { select: { participants: true, queue: true } },
      },
    });

    return rooms.map((r) => ({
      ...r,
      computedPositionMs: this.computeLivePositionMs(r),
      serverTimeMs: Date.now(),
    }));
  }

  async createRoom(
    hostId: string,
    dto: {
      name: string;
      description?: string;
      isPublic?: boolean;
      allowGuestControls?: boolean;
      initialTrackId?: string;
    },
  ) {
    let code = generateRoomCode();
    while (await this.prisma.listeningRoom.findUnique({ where: { code } })) {
      code = generateRoomCode();
    }

    const room = await this.prisma.listeningRoom.create({
      data: {
        name: dto.name.trim(),
        code,
        description: dto.description?.trim() ?? null,
        hostId,
        isPublic: dto.isPublic ?? true,
        allowGuestControls: dto.allowGuestControls ?? false,
        currentTrackId: dto.initialTrackId ?? null,
        participants: {
          create: {
            userId: hostId,
            role: RoomParticipantRole.HOST,
            isOnline: true,
          },
        },
      },
      include: {
        host: {
          select: {
            id: true,
            profile: { select: { username: true, displayName: true, avatarUrl: true } },
          },
        },
        currentTrack: { include: TRACK_INCLUDE },
      },
    });

    return room;
  }

  async getRoomStateByCode(code: string) {
    const room = await this.prisma.listeningRoom.findUnique({
      where: { code: code.toUpperCase() },
      include: {
        host: {
          select: {
            id: true,
            profile: { select: { username: true, displayName: true, avatarUrl: true } },
          },
        },
        currentTrack: { include: TRACK_INCLUDE },
        participants: {
          include: {
            user: {
              select: {
                id: true,
                profile: { select: { username: true, displayName: true, avatarUrl: true } },
              },
            },
          },
          orderBy: { joinedAt: 'asc' },
        },
        queue: {
          where: { played: false },
          orderBy: { position: 'asc' },
          include: {
            track: { include: TRACK_INCLUDE },
            addedBy: {
              select: {
                id: true,
                profile: { select: { username: true, displayName: true } },
              },
            },
          },
        },
      },
    });

    if (!room) throw new NotFoundException('Listening room not found');

    return {
      ...room,
      computedPositionMs: this.computeLivePositionMs(room),
      serverTimeMs: Date.now(),
    };
  }

  async joinRoom(code: string, userId: string) {
    const room = await this.prisma.listeningRoom.findUnique({
      where: { code: code.toUpperCase() },
    });
    if (!room || !room.isActive) throw new NotFoundException('Listening room not found');

    const role =
      room.hostId === userId ? RoomParticipantRole.HOST : RoomParticipantRole.LISTENER;

    await this.prisma.roomParticipant.upsert({
      where: { roomId_userId: { roomId: room.id, userId } },
      update: { isOnline: true },
      create: { roomId: room.id, userId, role, isOnline: true },
    });

    return this.getRoomStateByCode(room.code);
  }

  async setParticipantOffline(roomId: string, userId: string) {
    await this.prisma.roomParticipant
      .updateMany({
        where: { roomId, userId },
        data: { isOnline: false },
      })
      .catch(() => {});
  }

  async assertCanControl(roomId: string, userId: string) {
    const room = await this.prisma.listeningRoom.findUnique({ where: { id: roomId } });
    if (!room) throw new NotFoundException('Room not found');
    if (room.hostId === userId || room.allowGuestControls) return room;

    const participant = await this.prisma.roomParticipant.findUnique({
      where: { roomId_userId: { roomId, userId } },
    });
    if (participant?.role === RoomParticipantRole.MODERATOR) return room;

    throw new ForbiddenException('Only the room host or moderators can control playback');
  }

  async updatePlayback(
    code: string,
    userId: string,
    action: {
      isPlaying?: boolean;
      positionMs?: number;
      trackId?: string;
    },
  ) {
    const room = await this.prisma.listeningRoom.findUnique({
      where: { code: code.toUpperCase() },
      include: { currentTrack: { select: { duration: true } } },
    });
    if (!room) throw new NotFoundException('Room not found');
    await this.assertCanControl(room.id, userId);

    const currentComputed = this.computeLivePositionMs(room);
    const nextPositionMs =
      action.positionMs !== undefined
        ? Math.max(0, Math.round(action.positionMs))
        : action.trackId && action.trackId !== room.currentTrackId
          ? 0
          : currentComputed;

    await this.prisma.listeningRoom.update({
      where: { id: room.id },
      data: {
        currentTrackId: action.trackId ?? room.currentTrackId,
        isPlaying: action.isPlaying ?? room.isPlaying,
        playbackPositionMs: nextPositionMs,
        playbackUpdatedAt: new Date(),
      },
    });

    return this.getRoomStateByCode(room.code);
  }

  async addToQueue(code: string, userId: string, trackId: string) {
    const room = await this.prisma.listeningRoom.findUnique({
      where: { code: code.toUpperCase() },
    });
    if (!room) throw new NotFoundException('Room not found');

    const track = await this.prisma.track.findUnique({ where: { id: trackId } });
    if (!track) throw new NotFoundException('Track not found');

    const last = await this.prisma.roomQueueItem.findFirst({
      where: { roomId: room.id, played: false },
      orderBy: { position: 'desc' },
    });

    await this.prisma.roomQueueItem.create({
      data: {
        roomId: room.id,
        trackId,
        addedById: userId,
        position: (last?.position ?? 0) + 1,
      },
    });

    // If room had no active track, load this one immediately
    if (!room.currentTrackId) {
      await this.prisma.listeningRoom.update({
        where: { id: room.id },
        data: {
          currentTrackId: trackId,
          playbackPositionMs: 0,
          playbackUpdatedAt: new Date(),
        },
      });
    }

    return this.getRoomStateByCode(room.code);
  }

  async advanceNextTrack(code: string, userId: string) {
    const room = await this.prisma.listeningRoom.findUnique({
      where: { code: code.toUpperCase() },
    });
    if (!room) throw new NotFoundException('Room not found');
    await this.assertCanControl(room.id, userId);

    const nextItem = await this.prisma.roomQueueItem.findFirst({
      where: { roomId: room.id, played: false },
      orderBy: { position: 'asc' },
    });

    if (nextItem) {
      await this.prisma.$transaction([
        this.prisma.roomQueueItem.update({
          where: { id: nextItem.id },
          data: { played: true },
        }),
        this.prisma.listeningRoom.update({
          where: { id: room.id },
          data: {
            currentTrackId: nextItem.trackId,
            isPlaying: true,
            playbackPositionMs: 0,
            playbackUpdatedAt: new Date(),
          },
        }),
      ]);
    } else {
      await this.prisma.listeningRoom.update({
        where: { id: room.id },
        data: { isPlaying: false, playbackPositionMs: 0, playbackUpdatedAt: new Date() },
      });
    }

    return this.getRoomStateByCode(room.code);
  }

  async removeQueueItem(code: string, itemId: string, userId: string) {
    const room = await this.prisma.listeningRoom.findUnique({
      where: { code: code.toUpperCase() },
    });
    if (!room) throw new NotFoundException('Room not found');
    await this.assertCanControl(room.id, userId);

    await this.prisma.roomQueueItem.deleteMany({
      where: { id: itemId, roomId: room.id },
    });
    return this.getRoomStateByCode(room.code);
  }

  async updateSettings(
    code: string,
    userId: string,
    dto: { allowGuestControls?: boolean; isPublic?: boolean; name?: string },
  ) {
    const room = await this.prisma.listeningRoom.findUnique({
      where: { code: code.toUpperCase() },
    });
    if (!room) throw new NotFoundException('Room not found');
    if (room.hostId !== userId) {
      throw new ForbiddenException('Only the host can update room settings');
    }

    await this.prisma.listeningRoom.update({
      where: { id: room.id },
      data: dto,
    });
    return this.getRoomStateByCode(room.code);
  }
}
