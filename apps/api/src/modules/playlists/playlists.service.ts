import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  ConflictException,
} from '@nestjs/common';
import { Role, VideoContentType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CacheService } from '../../cache/cache.service';
import { CacheInvalidatorService } from '../../cache/cache-invalidator.service';
import { CACHE_TTL, UserCacheKeys } from '../../cache/cache.constants';
import { StorageService } from '../../storage/storage.service';
import { YouTubeService } from '../youtube/youtube.service';
import { PlaylistsGateway } from './playlists.gateway';
import { slugify } from '../../common/utils/slug.util';
import { AuthUser } from '../../common/decorators/current-user.decorator';

export interface AddPlaylistVideoDto {
  videoId: string;
  title?: string;
  artist?: string;
  channelId?: string;
  channelTitle?: string;
  thumbnailUrl?: string;
  durationSec?: number;
  genre?: string;
  countryCode?: string;
  language?: string;
  contentType?: VideoContentType;
}

@Injectable()
export class PlaylistsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly youtube: YouTubeService,
    private readonly gateway: PlaylistsGateway,
    private readonly cache: CacheService,
    private readonly invalidator: CacheInvalidatorService,
  ) {}

  async listPublic(page = 1, limit = 20) {
    const [items, total] = await Promise.all([
      this.prisma.playlist.findMany({
        where: { isPublic: true },
        orderBy: [{ isEditorial: 'desc' }, { updatedAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: {
          owner: {
            select: {
              id: true,
              profile: { select: { username: true, displayName: true, avatarUrl: true } },
            },
          },
          _count: { select: { items: true, followers: true } },
        },
      }),
      this.prisma.playlist.count({ where: { isPublic: true } }),
    ]);
    return { items, total, page, limit };
  }

  async getDetail(idOrSlugOrCode: string, viewer?: AuthUser) {
    const viewerScope = viewer ? `u:${viewer.id}` : 'anon';
    const cacheKey = UserCacheKeys.playlistDetail(idOrSlugOrCode, viewerScope);
    const cached = await this.cache.get<Record<string, unknown>>(cacheKey, {
      namespace: 'user',
    });
    if (cached) return cached as never;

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
        items: {
          orderBy: { position: 'asc' },
          include: {
            addedBy: {
              select: {
                id: true,
                profile: { select: { username: true, displayName: true } },
              },
            },
          },
        },
        _count: { select: { followers: true, items: true } },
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

    const mappedItems = playlist.items.map((item) => ({
      id: item.id,
      position: item.position,
      addedAt: item.addedAt,
      addedBy: item.addedBy,
      song: {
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
        contentType: item.contentType,
        contentTypeLabel: item.contentType.replace(/_/g, ' '),
        verifiedOfficial:
          item.contentType === VideoContentType.OFFICIAL_MUSIC_VIDEO ||
          item.contentType === VideoContentType.OFFICIAL_AUDIO,
        availability: 'AVAILABLE' as const,
        embeddable: true,
        youtubeUrl: `https://www.youtube.com/watch?v=${item.videoId}`,
        genre: item.genre,
        countryCode: item.countryCode,
        language: item.language,
        metadataFetchedAt: item.metadataRefreshedAt.toISOString(),
      },
    }));

    const detail = {
      ...playlist,
      items: mappedItems,
      isOwner: viewer?.id === playlist.ownerId,
      canEditTracks:
        Boolean(viewer) &&
        (viewer?.id === playlist.ownerId ||
          playlist.isCollaborative ||
          viewer?.role === Role.ADMIN),
      isFollowing,
    };

    await this.cache.set(
      UserCacheKeys.playlistDetail(playlist.id, viewerScope),
      detail,
      CACHE_TTL.PLAYLIST_DETAIL,
      'user',
    );
    if (idOrSlugOrCode !== playlist.id) {
      await this.cache.set(cacheKey, detail, CACHE_TTL.PLAYLIST_DETAIL, 'user');
    }

    return detail;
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
    const created = await this.prisma.playlist.create({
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
        _count: { select: { items: true, followers: true } },
      },
    });
    await this.invalidator.onPlaylistListChanged(userId, created.id);
    return created;
  }

  private assertOwnerOrAdmin(playlist: { ownerId: string }, user: AuthUser) {
    if (playlist.ownerId !== user.id && user.role !== Role.ADMIN) {
      throw new ForbiddenException('Only the playlist owner can perform this action');
    }
  }

  private assertCanModifyItems(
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
    await this.invalidator.onPlaylistListChanged(playlist.ownerId, playlistId);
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
    await this.invalidator.onPlaylistListChanged(playlist.ownerId, playlistId);
    return { coverUrl: asset.url, playlist: updated };
  }

  async delete(playlistId: string, user: AuthUser) {
    const playlist = await this.prisma.playlist.findUnique({ where: { id: playlistId } });
    if (!playlist) throw new NotFoundException('Playlist not found');
    this.assertOwnerOrAdmin(playlist, user);

    await this.prisma.playlist.delete({ where: { id: playlistId } });
    await this.invalidator.onPlaylistListChanged(playlist.ownerId, playlistId);
    return { deleted: true };
  }

  async addItem(playlistId: string, dto: AddPlaylistVideoDto, user: AuthUser) {
    const playlist = await this.prisma.playlist.findUnique({ where: { id: playlistId } });
    if (!playlist) throw new NotFoundException('Playlist not found');
    this.assertCanModifyItems(playlist, user);

    const exists = await this.prisma.playlistItem.findUnique({
      where: { playlistId_videoId: { playlistId, videoId: dto.videoId } },
    });
    if (exists) {
      throw new ConflictException('Song is already in this playlist');
    }

    let titleRef = dto.title?.trim();
    let artistRef = dto.artist?.trim();
    let channelId = dto.channelId ?? null;
    let channelTitle = dto.channelTitle ?? null;
    let thumbnailUrl = dto.thumbnailUrl ?? `https://i.ytimg.com/vi/${dto.videoId}/hqdefault.jpg`;
    let durationSec = dto.durationSec ?? 0;
    let contentType = dto.contentType ?? VideoContentType.OTHER;

    if ((!titleRef || !artistRef) && this.youtube.isConfigured()) {
      const [live] = await this.youtube.getVideosByIds([dto.videoId]);
      if (live) {
        titleRef = titleRef || live.title;
        artistRef = artistRef || live.artist;
        channelId = channelId || live.channelId;
        channelTitle = channelTitle || live.channelTitle;
        thumbnailUrl = live.thumbnailUrl;
        durationSec = live.durationSec;
        contentType = live.contentType;
      }
    }

    const last = await this.prisma.playlistItem.findFirst({
      where: { playlistId },
      orderBy: { position: 'desc' },
    });

    const entry = await this.prisma.playlistItem.create({
      data: {
        playlistId,
        videoId: dto.videoId,
        position: (last?.position ?? 0) + 1,
        titleRef: titleRef || 'YouTube Track',
        artistRef: artistRef || 'Unknown Artist',
        channelId,
        channelTitle,
        thumbnailUrl,
        durationSec,
        genre: dto.genre ?? null,
        countryCode: dto.countryCode ?? null,
        language: dto.language ?? null,
        contentType,
        addedById: user.id,
      },
      include: {
        addedBy: { select: { id: true, profile: { select: { username: true, displayName: true } } } },
      },
    });

    if (!playlist.coverUrl && thumbnailUrl) {
      await this.prisma.playlist.update({
        where: { id: playlistId },
        data: { coverUrl: thumbnailUrl },
      });
    }

    this.gateway.broadcastUpdate(playlistId, 'playlist:track_added', entry);
    await this.invalidator.onPlaylistItemsChanged(playlistId, user.id);
    return entry;
  }

  async removeItem(playlistId: string, videoId: string, user: AuthUser) {
    const playlist = await this.prisma.playlist.findUnique({ where: { id: playlistId } });
    if (!playlist) throw new NotFoundException('Playlist not found');
    this.assertCanModifyItems(playlist, user);

    await this.prisma.playlistItem.deleteMany({ where: { playlistId, videoId } });
    this.gateway.broadcastUpdate(playlistId, 'playlist:track_removed', { playlistId, videoId });
    await this.invalidator.onPlaylistItemsChanged(playlistId, user.id);
    return { removed: true };
  }

  async reorderItems(playlistId: string, videoIds: string[], user: AuthUser) {
    const playlist = await this.prisma.playlist.findUnique({ where: { id: playlistId } });
    if (!playlist) throw new NotFoundException('Playlist not found');
    this.assertCanModifyItems(playlist, user);

    await this.prisma.$transaction(
      videoIds.map((videoId, index) =>
        this.prisma.playlistItem.updateMany({
          where: { playlistId, videoId },
          data: { position: index + 1 },
        }),
      ),
    );

    this.gateway.broadcastUpdate(playlistId, 'playlist:reordered', { playlistId, videoIds });
    await this.invalidator.onPlaylistItemsChanged(playlistId, user.id);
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
      await this.invalidator.onPlaylistListChanged(userId, playlistId);
      return { following: false };
    }

    await this.prisma.playlistFollower.create({ data: { userId, playlistId } });
    await this.invalidator.onPlaylistListChanged(userId, playlistId);
    return { following: true };
  }
}
