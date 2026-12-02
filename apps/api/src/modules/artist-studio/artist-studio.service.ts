import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { AlbumType, ContentStatus, Role } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../../storage/storage.service';
import { AuditService } from '../audit/audit.service';
import { slugify } from '../../common/utils/slug.util';
import { TRACK_INCLUDE } from '../library/library.service';

@Injectable()
export class ArtistStudioService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
  ) {}

  async getMyArtistDashboard(userId: string) {
    const artist = await this.prisma.artist.findUnique({
      where: { userId },
      include: {
        albums: {
          orderBy: { createdAt: 'desc' },
          include: { _count: { select: { tracks: true } } },
        },
        tracks: {
          orderBy: { createdAt: 'desc' },
          include: TRACK_INCLUDE,
        },
        releases: {
          orderBy: { submittedAt: 'desc' },
          include: { album: true },
        },
        _count: { select: { followers: true, tracks: true, albums: true } },
      },
    });

    if (!artist) {
      return { hasArtistProfile: false, artist: null };
    }

    const trackIds = artist.tracks.map((t) => t.id);
    const totalPlays = artist.tracks.reduce((sum, t) => sum + t.playCount, 0);

    const recentHistory = trackIds.length
      ? await this.prisma.listeningHistory.findMany({
          where: { trackId: { in: trackIds } },
          orderBy: { playedAt: 'desc' },
          take: 500,
        })
      : [];

    const uniqueListeners = new Set(recentHistory.map((h) => h.userId)).size;
    const totalLikes = trackIds.length
      ? await this.prisma.likedTrack.count({ where: { trackId: { in: trackIds } } })
      : 0;

    return {
      hasArtistProfile: true,
      artist,
      analytics: {
        totalPlays,
        followers: artist._count.followers,
        uniqueListeners,
        totalLikes,
        publishedTracks: artist.tracks.filter((t) => t.status === ContentStatus.PUBLISHED).length,
        pendingTracks: artist.tracks.filter((t) => t.status === ContentStatus.PENDING_APPROVAL)
          .length,
      },
    };
  }

  async createOrUpdateArtistProfile(
    userId: string,
    dto: { name: string; bio?: string; country?: string; imageUrl?: string },
  ) {
    const existing = await this.prisma.artist.findUnique({ where: { userId } });
    if (existing) {
      return this.prisma.artist.update({
        where: { id: existing.id },
        data: {
          name: dto.name.trim(),
          bio: dto.bio,
          country: dto.country,
          imageUrl: dto.imageUrl ?? existing.imageUrl,
        },
      });
    }

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (user && user.role === Role.USER) {
      await this.prisma.user.update({
        where: { id: userId },
        data: { role: Role.ARTIST },
      });
    }

    const artist = await this.prisma.artist.create({
      data: {
        userId,
        name: dto.name.trim(),
        slug: slugify(dto.name, true),
        bio: dto.bio ?? null,
        country: dto.country ?? null,
        imageUrl: dto.imageUrl ?? null,
        sourceProvider: 'artist_upload',
        sourceId: `artist_user_${userId}`,
      },
    });

    await this.audit.log({
      actorId: userId,
      action: 'ARTIST_PROFILE_CREATED',
      entityType: 'Artist',
      entityId: artist.id,
    });

    return artist;
  }

  private async requireArtist(userId: string) {
    const artist = await this.prisma.artist.findUnique({ where: { userId } });
    if (!artist) {
      throw new ForbiddenException('Please create an artist profile first');
    }
    return artist;
  }

  async createAlbum(
    userId: string,
    dto: {
      title: string;
      albumType?: AlbumType;
      releaseDate?: string;
      description?: string;
      coverUrl?: string;
    },
  ) {
    const artist = await this.requireArtist(userId);
    const album = await this.prisma.album.create({
      data: {
        title: dto.title.trim(),
        slug: slugify(`${dto.title}-${artist.name}`, true),
        artistId: artist.id,
        albumType: dto.albumType || AlbumType.ALBUM,
        releaseDate: dto.releaseDate ? new Date(dto.releaseDate) : new Date(),
        description: dto.description ?? null,
        coverUrl: dto.coverUrl ?? null,
        status: ContentStatus.PENDING_APPROVAL,
        sourceProvider: 'artist_upload',
        sourceId: `album_${Date.now()}_${artist.id}`,
      },
    });

    return album;
  }

  async uploadTrack(
    userId: string,
    audioFile: Express.Multer.File,
    dto: {
      title: string;
      duration: number;
      albumId?: string;
      genreIds?: string[];
      coverUrl?: string;
      licenseType?: string;
      explicit?: boolean;
      trackNumber?: number;
    },
  ) {
    const artist = await this.requireArtist(userId);
    if (!audioFile) throw new BadRequestException('Audio file is required');

    if (dto.albumId) {
      const album = await this.prisma.album.findUnique({ where: { id: dto.albumId } });
      if (!album || album.artistId !== artist.id) {
        throw new ForbiddenException('Album does not belong to your artist profile');
      }
    }

    const asset = await this.storage.uploadFile({
      file: audioFile,
      folder: 'audio',
      kind: 'audio',
      uploadedById: userId,
    });

    const licenseType = dto.licenseType || 'Direct Artist License (Authorized on SONORA)';
    const track = await this.prisma.track.create({
      data: {
        title: dto.title.trim(),
        slug: slugify(`${dto.title}-${artist.name}`, true),
        artistId: artist.id,
        albumId: dto.albumId ?? null,
        duration: Math.max(5, Math.round(dto.duration || 180)),
        trackNumber: dto.trackNumber ?? 1,
        releaseDate: new Date(),
        coverUrl: dto.coverUrl ?? artist.imageUrl ?? null,
        audioUrl: asset.url,
        storageKey: asset.key,
        mimeType: asset.mimeType,
        sourceProvider: 'artist_upload',
        sourceId: `track_${asset.id}`,
        licenseType,
        attribution: `"${dto.title.trim()}" by ${artist.name} — Uploaded directly to SONORA (${licenseType})`,
        explicit: Boolean(dto.explicit),
        status: ContentStatus.PENDING_APPROVAL, // Requires admin approval before public publishing!
      },
      include: TRACK_INCLUDE,
    });

    if (dto.genreIds?.length) {
      for (const genreId of dto.genreIds) {
        await this.prisma.trackGenre
          .create({ data: { trackId: track.id, genreId } })
          .catch(() => {});
      }
    }

    // Create a pending ArtistRelease review entry so Admin can approve/reject
    await this.prisma.artistRelease.create({
      data: {
        artistId: artist.id,
        albumId: dto.albumId ?? null,
        title: dto.title.trim(),
        description: `Track upload pending moderation review (Track ID: ${track.id})`,
        coverUrl: track.coverUrl,
        releaseType: dto.albumId ? AlbumType.ALBUM : AlbumType.SINGLE,
        status: ContentStatus.PENDING_APPROVAL,
      },
    });

    await this.audit.log({
      actorId: userId,
      action: 'ARTIST_TRACK_SUBMITTED',
      entityType: 'Track',
      entityId: track.id,
      metadata: { title: track.title, storageKey: asset.key },
    });

    return track;
  }

  async deleteMyTrack(userId: string, trackId: string) {
    const artist = await this.requireArtist(userId);
    const track = await this.prisma.track.findUnique({ where: { id: trackId } });
    if (!track) throw new NotFoundException('Track not found');
    if (track.artistId !== artist.id) {
      throw new ForbiddenException('You do not own this track');
    }

    if (track.storageKey) {
      await this.storage.deleteAsset(track.storageKey);
    }
    await this.prisma.track.delete({ where: { id: trackId } });
    return { deleted: true };
  }
}
