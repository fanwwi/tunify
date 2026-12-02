import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  ConflictException,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../../storage/storage.service';
import { PlaylistsGateway } from './playlists.gateway';
import { TRACK_INCLUDE } from '../library/library.service';
import { slugify } from '../../common/utils/slug.util';
import { AuthUser } from '../../common/decorators/current-user.decorator';

@Injectable()
export class PlaylistsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly gateway: PlaylistsGateway,
  ) {}

  async listPublic(page = 1, limit = 20) {
    const [items, total] = await Promise.all([
      this.prisma.playlist.findMany({
        where: { isPublic: true },
        orderBy: [{ isEditorial: 'desc' }, { updatedAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: {
          owner: { select: { id: true, profile: { select: { username: true, displayName: true, avatarUrl: true } } } },
          _count: { select: { tracks: true, followers: true } },
        },
      }),
      this.prisma.playlist.count({ where: { isPublic: true } }),
    ]);
    return { items, total, page, limit };
  }

  async getDetail(idOrSlugOrCode: string, viewer?: AuthUser) {
    const playlist = await this.prisma.playlist.findFirst({
      where: {
        OR: [
          { id: idOrSlugOrCode },
          { slug: idOrSlugOrCode },
          { shareCode: idOrSlugOrCode },
        ],
      },
      include: {
        owner: {
          select: {
            id: true,
            profile: { select: { username: true, displayName: true, avatarUrl: true } },
          },
        },
        tracks: {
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
        _count: { select: { followers: true, tracks: true } },
      },
    });

    if (!playlist) throw new NotFoundException('Playlist not found');
    if (
      !playlist.isPublic &&
      playlist.ownerId !== viewer?.id &&
      viewer?.role !== Role.ADMIN
    ) {
      throw new ForbiddenException('This playlist is private');
    }

    let isFollowing = false;
    if (viewer) {
      const f = await this.prisma.playlistFollower.findUnique({
        where: { userId_playlistId: { userId: viewer.id, playlistId: playlist.id } },
      });
      isFollowing = Boolean(f);
    }

    return {
      ...playlist,
      isOwner: viewer?.id === playlist.ownerId,
      canEditTracks:
        Boolean(viewer) &&
        (viewer?.id === playlist.ownerId ||
          playlist.isCollaborative ||
          viewer?.role === Role.ADMIN),
      isFollowing,
    };
  }

  async create(
    userId: string,
    dto: {
      title: string;
      description?: string;
      isPublic?: boolean;
      isCollaborative?: boolean;
    },
  ) {
    return this.prisma.playlist.create({
      data: {
        title: dto.title.trim(),
        slug: slugify(dto.title, true),
        description: dto.description?.trim() ?? null,
        ownerId: userId,
        isPublic: dto.isPublic ?? true,
        isCollaborative: dto.isCollaborative ?? false,
      },
      include: {
        owner: { select: { id: true, profile: { select: { username: true, displayName: true } } } },
        _count: { select: { tracks: true, followers: true } },
      },
    });
  }

  private assertOwnerOrAdmin(playlist: { ownerId: string }, user: AuthUser) {
    if (playlist.ownerId !== user.id && user.role !== Role.ADMIN) {
      throw new ForbiddenException('Only the playlist owner can perform this action');
    }
  }

  private assertCanModifyTracks(
    playlist: { ownerId: string; isCollaborative: boolean },
    user: AuthUser,
  ) {
    if (
      playlist.ownerId !== user.id &&
      !playlist.isCollaborative &&
      user.role !== Role.ADMIN
    ) {
      throw new ForbiddenException('You do not have permission to edit tracks in this playlist');
    }
  }

  async update(
    playlistId: string,
    user: AuthUser,
    dto: {
      title?: string;
      description?: string;
      isPublic?: boolean;
      isCollaborative?: boolean;
      coverUrl?: string;
    },
  ) {
    const playlist = await this.prisma.playlist.findUnique({ where: { id: playlistId } });
    if (!playlist) throw new NotFoundException('Playlist not found');
    this.assertOwnerOrAdmin(playlist, user);

    const updated = await this.prisma.playlist.update({
      where: { id: playlistId },
      data: {
        title: dto.title?.trim(),
        description: dto.description,
        isPublic: dto.isPublic,
        isCollaborative: dto.isCollaborative,
        coverUrl: dto.coverUrl,
      },
    });

    this.gateway.broadcastUpdate(playlistId, 'playlist:updated', updated);
    return updated;
  }

  async uploadCover(playlistId: string, user: AuthUser, file: Express.Multer.File) {
    const playlist = await this.prisma.playlist.findUnique({ where: { id: playlistId } });
    if (!playlist) throw new NotFoundException('Playlist not found');
    this.assertOwnerOrAdmin(playlist, user);

    const asset = await this.storage.uploadFile({
      file,
      folder: 'playlists',
      kind: 'image',
      uploadedById: user.id,
    });

    const updated = await this.prisma.playlist.update({
      where: { id: playlistId },
      data: { coverUrl: asset.url },
    });

    this.gateway.broadcastUpdate(playlistId, 'playlist:updated', updated);
    return { coverUrl: asset.url, playlist: updated };
  }

  async delete(playlistId: string, user: AuthUser) {
    const playlist = await this.prisma.playlist.findUnique({ where: { id: playlistId } });
    if (!playlist) throw new NotFoundException('Playlist not found');
    this.assertOwnerOrAdmin(playlist, user);

    await this.prisma.playlist.delete({ where: { id: playlistId } });
    return { deleted: true };
  }

  async addTrack(playlistId: string, trackId: string, user: AuthUser) {
    const playlist = await this.prisma.playlist.findUnique({ where: { id: playlistId } });
    if (!playlist) throw new NotFoundException('Playlist not found');
    this.assertCanModifyTracks(playlist, user);

    const track = await this.prisma.track.findUnique({ where: { id: trackId } });
    if (!track) throw new NotFoundException('Track not found');

    const exists = await this.prisma.playlistTrack.findUnique({
      where: { playlistId_trackId: { playlistId, trackId } },
    });
    if (exists) {
      throw new ConflictException('Track is already in this playlist');
    }

    const last = await this.prisma.playlistTrack.findFirst({
      where: { playlistId },
      orderBy: { position: 'desc' },
    });

    const entry = await this.prisma.playlistTrack.create({
      data: {
        playlistId,
        trackId,
        position: (last?.position ?? 0) + 1,
        addedById: user.id,
      },
      include: {
        track: { include: TRACK_INCLUDE },
        addedBy: { select: { id: true, profile: { select: { username: true, displayName: true } } } },
      },
    });

    // Automatically set playlist cover from first track if none set
    if (!playlist.coverUrl && track.coverUrl) {
      await this.prisma.playlist.update({
        where: { id: playlistId },
        data: { coverUrl: track.coverUrl },
      });
    }

    this.gateway.broadcastUpdate(playlistId, 'playlist:track_added', entry);
    return entry;
  }

  async removeTrack(playlistId: string, trackId: string, user: AuthUser) {
    const playlist = await this.prisma.playlist.findUnique({ where: { id: playlistId } });
    if (!playlist) throw new NotFoundException('Playlist not found');
    this.assertCanModifyTracks(playlist, user);

    await this.prisma.playlistTrack.deleteMany({ where: { playlistId, trackId } });
    this.gateway.broadcastUpdate(playlistId, 'playlist:track_removed', { playlistId, trackId });
    return { removed: true };
  }

  async reorderTracks(playlistId: string, trackIds: string[], user: AuthUser) {
    const playlist = await this.prisma.playlist.findUnique({ where: { id: playlistId } });
    if (!playlist) throw new NotFoundException('Playlist not found');
    this.assertCanModifyTracks(playlist, user);

    await this.prisma.$transaction(
      trackIds.map((trackId, index) =>
        this.prisma.playlistTrack.updateMany({
          where: { playlistId, trackId },
          data: { position: index + 1 },
        }),
      ),
    );

    this.gateway.broadcastUpdate(playlistId, 'playlist:reordered', { playlistId, trackIds });
    return { reordered: true };
  }

  async toggleFollow(playlistId: string, userId: string) {
    const playlist = await this.prisma.playlist.findUnique({ where: { id: playlistId } });
    if (!playlist || !playlist.isPublic) {
      throw new NotFoundException('Public playlist not found');
    }

    const existing = await this.prisma.playlistFollower.findUnique({
      where: { userId_playlistId: { userId, playlistId } },
    });

    if (existing) {
      await this.prisma.playlistFollower.delete({ where: { id: existing.id } });
      return { following: false };
    }

    await this.prisma.playlistFollower.create({ data: { userId, playlistId } });
    return { following: true };
  }
}
