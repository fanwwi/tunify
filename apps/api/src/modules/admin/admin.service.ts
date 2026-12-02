import { Injectable, NotFoundException } from '@nestjs/common';
import { ContentStatus, ReportStatus, Role } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { IngestionService } from '../ingestion/ingestion.service';
import { CacheService } from '../../cache/cache.service';
import { slugify } from '../../common/utils/slug.util';

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly ingestion: IngestionService,
    private readonly cache: CacheService,
  ) {}

  async getPlatformAnalytics() {
    const [
      usersCount,
      artistsCount,
      albumsCount,
      tracksCount,
      publishedTracksCount,
      pendingTracksCount,
      playlistsCount,
      genresCount,
      openReportsCount,
      pendingReleasesCount,
      activeRoomsCount,
      totalPlayAgg,
      storageAgg,
      recentPlaysCount,
    ] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.artist.count(),
      this.prisma.album.count(),
      this.prisma.track.count(),
      this.prisma.track.count({ where: { status: ContentStatus.PUBLISHED } }),
      this.prisma.track.count({ where: { status: ContentStatus.PENDING_APPROVAL } }),
      this.prisma.playlist.count(),
      this.prisma.genre.count(),
      this.prisma.report.count({ where: { status: ReportStatus.OPEN } }),
      this.prisma.artistRelease.count({ where: { status: ContentStatus.PENDING_APPROVAL } }),
      this.prisma.listeningRoom.count({ where: { isActive: true } }),
      this.prisma.track.aggregate({ _sum: { playCount: true } }),
      this.prisma.storageAsset.aggregate({ _sum: { sizeBytes: true }, _count: true }),
      this.prisma.listeningHistory.count(),
    ]);

    return {
      totals: {
        users: usersCount,
        artists: artistsCount,
        albums: albumsCount,
        tracks: tracksCount,
        publishedTracks: publishedTracksCount,
        pendingTracks: pendingTracksCount,
        playlists: playlistsCount,
        genres: genresCount,
        totalPlays: totalPlayAgg._sum.playCount ?? 0,
        listeningEvents: recentPlaysCount,
        openReports: openReportsCount,
        pendingReleases: pendingReleasesCount,
        activeRooms: activeRoomsCount,
        storageAssets: storageAgg._count,
        storageBytes: storageAgg._sum.sizeBytes ?? 0,
      },
      infrastructure: {
        redisConnected: this.cache.isRedisConnected(),
      },
    };
  }

  async listUsers(q?: string, page = 1, limit = 30) {
    const where = q
      ? {
          OR: [
            { email: { contains: q, mode: 'insensitive' as const } },
            { profile: { username: { contains: q, mode: 'insensitive' as const } } },
            { profile: { displayName: { contains: q, mode: 'insensitive' as const } } },
          ],
        }
      : undefined;

    const [items, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          email: true,
          role: true,
          isActive: true,
          lastLoginAt: true,
          createdAt: true,
          profile: { select: { username: true, displayName: true, avatarUrl: true } },
          _count: { select: { playlists: true, likedTracks: true, listeningHistory: true } },
        },
      }),
      this.prisma.user.count({ where }),
    ]);
    return { items, total, page, limit };
  }

  async updateUser(
    adminId: string,
    targetUserId: string,
    dto: { role?: Role; isActive?: boolean },
  ) {
    const user = await this.prisma.user.findUnique({ where: { id: targetUserId } });
    if (!user) throw new NotFoundException('User not found');

    const updated = await this.prisma.user.update({
      where: { id: targetUserId },
      data: { role: dto.role, isActive: dto.isActive },
      select: { id: true, email: true, role: true, isActive: true },
    });

    await this.audit.log({
      actorId: adminId,
      action: 'ADMIN_USER_UPDATED',
      entityType: 'User',
      entityId: targetUserId,
      metadata: dto,
    });
    return updated;
  }

  async listArtists(page = 1, limit = 30) {
    const [items, total] = await Promise.all([
      this.prisma.artist.findMany({
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: { _count: { select: { tracks: true, albums: true, followers: true } } },
      }),
      this.prisma.artist.count(),
    ]);
    return { items, total, page, limit };
  }

  async updateArtist(
    adminId: string,
    artistId: string,
    dto: { verified?: boolean; name?: string; bio?: string },
  ) {
    const updated = await this.prisma.artist.update({
      where: { id: artistId },
      data: dto,
    });
    await this.audit.log({
      actorId: adminId,
      action: 'ADMIN_ARTIST_UPDATED',
      entityType: 'Artist',
      entityId: artistId,
      metadata: dto,
    });
    return updated;
  }

  async listTracks(status?: ContentStatus, q?: string, page = 1, limit = 30) {
    const where = {
      ...(status ? { status } : {}),
      ...(q
        ? {
            OR: [
              { title: { contains: q, mode: 'insensitive' as const } },
              { artist: { name: { contains: q, mode: 'insensitive' as const } } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.track.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          artist: { select: { id: true, name: true } },
          album: { select: { id: true, title: true } },
        },
      }),
      this.prisma.track.count({ where }),
    ]);
    return { items, total, page, limit };
  }

  async updateTrackStatus(adminId: string, trackId: string, status: ContentStatus) {
    const updated = await this.prisma.track.update({
      where: { id: trackId },
      data: { status },
    });
    await this.cache.del('catalog:landing');
    await this.audit.log({
      actorId: adminId,
      action: 'ADMIN_TRACK_STATUS_UPDATED',
      entityType: 'Track',
      entityId: trackId,
      metadata: { status },
    });
    return updated;
  }

  async deleteTrack(adminId: string, trackId: string) {
    await this.prisma.track.delete({ where: { id: trackId } });
    await this.cache.del('catalog:landing');
    await this.audit.log({
      actorId: adminId,
      action: 'ADMIN_TRACK_DELETED',
      entityType: 'Track',
      entityId: trackId,
    });
    return { deleted: true };
  }

  async listAlbums(page = 1, limit = 30) {
    const [items, total] = await Promise.all([
      this.prisma.album.findMany({
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          artist: { select: { id: true, name: true } },
          _count: { select: { tracks: true } },
        },
      }),
      this.prisma.album.count(),
    ]);
    return { items, total, page, limit };
  }

  async updateAlbumStatus(adminId: string, albumId: string, status: ContentStatus) {
    const updated = await this.prisma.album.update({
      where: { id: albumId },
      data: { status },
    });
    await this.audit.log({
      actorId: adminId,
      action: 'ADMIN_ALBUM_STATUS_UPDATED',
      entityType: 'Album',
      entityId: albumId,
      metadata: { status },
    });
    return updated;
  }

  async createGenre(adminId: string, dto: { name: string; color?: string; description?: string }) {
    const genre = await this.prisma.genre.create({
      data: {
        name: dto.name.trim(),
        slug: slugify(dto.name),
        color: dto.color || '#A78BFA',
        description: dto.description ?? null,
      },
    });
    await this.audit.log({
      actorId: adminId,
      action: 'ADMIN_GENRE_CREATED',
      entityType: 'Genre',
      entityId: genre.id,
    });
    return genre;
  }

  async deleteGenre(adminId: string, genreId: string) {
    await this.prisma.genre.delete({ where: { id: genreId } });
    await this.audit.log({
      actorId: adminId,
      action: 'ADMIN_GENRE_DELETED',
      entityType: 'Genre',
      entityId: genreId,
    });
    return { deleted: true };
  }

  async listPlaylists(page = 1, limit = 30) {
    const [items, total] = await Promise.all([
      this.prisma.playlist.findMany({
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          owner: { select: { id: true, email: true, profile: { select: { username: true } } } },
          _count: { select: { tracks: true, followers: true } },
        },
      }),
      this.prisma.playlist.count(),
    ]);
    return { items, total, page, limit };
  }

  async updatePlaylistModeration(
    adminId: string,
    playlistId: string,
    dto: { isEditorial?: boolean; isPublic?: boolean },
  ) {
    const updated = await this.prisma.playlist.update({
      where: { id: playlistId },
      data: dto,
    });
    await this.audit.log({
      actorId: adminId,
      action: 'ADMIN_PLAYLIST_MODERATED',
      entityType: 'Playlist',
      entityId: playlistId,
      metadata: dto,
    });
    return updated;
  }

  async listPendingReleases() {
    return this.prisma.artistRelease.findMany({
      orderBy: { submittedAt: 'desc' },
      take: 50,
      include: {
        artist: { select: { id: true, name: true, slug: true } },
        album: { select: { id: true, title: true } },
        reviewedBy: { select: { id: true, email: true } },
      },
    });
  }

  async reviewRelease(
    adminId: string,
    releaseId: string,
    dto: { decision: 'APPROVE' | 'REJECT'; reviewNotes?: string },
  ) {
    const release = await this.prisma.artistRelease.findUnique({ where: { id: releaseId } });
    if (!release) throw new NotFoundException('Release not found');

    const newStatus =
      dto.decision === 'APPROVE' ? ContentStatus.PUBLISHED : ContentStatus.REJECTED;

    const updated = await this.prisma.artistRelease.update({
      where: { id: releaseId },
      data: {
        status: newStatus,
        reviewedById: adminId,
        reviewedAt: new Date(),
        reviewNotes: dto.reviewNotes ?? null,
      },
    });

    // Publish or reject associated pending album & tracks for that artist
    if (release.albumId) {
      await this.prisma.album.update({
        where: { id: release.albumId },
        data: { status: newStatus },
      });
      await this.prisma.track.updateMany({
        where: { albumId: release.albumId, status: ContentStatus.PENDING_APPROVAL },
        data: { status: newStatus },
      });
    } else {
      await this.prisma.track.updateMany({
        where: {
          artistId: release.artistId,
          title: release.title,
          status: ContentStatus.PENDING_APPROVAL,
        },
        data: { status: newStatus },
      });
    }

    await this.cache.del('catalog:landing');
    await this.audit.log({
      actorId: adminId,
      action: `ADMIN_RELEASE_${dto.decision}D`,
      entityType: 'ArtistRelease',
      entityId: releaseId,
      metadata: { reviewNotes: dto.reviewNotes },
    });

    return updated;
  }

  async getIngestionOverview() {
    await this.ingestion.ensureMusicSources();
    const [sources, jobs] = await Promise.all([
      this.prisma.musicSource.findMany({ orderBy: { name: 'asc' } }),
      this.prisma.ingestionJob.findMany({
        orderBy: { startedAt: 'desc' },
        take: 25,
        include: { source: { select: { name: true, providerKey: true } } },
      }),
    ]);

    // Count tracks per provider
    const counts = await this.prisma.track.groupBy({
      by: ['sourceProvider'],
      _count: { id: true },
    });
    const countMap = new Map(counts.map((c) => [c.sourceProvider, c._count.id]));

    return {
      sources: sources.map((s) => ({
        ...s,
        trackCount: countMap.get(s.providerKey) ?? 0,
      })),
      jobs,
    };
  }

  async triggerIngestion(
    adminId: string,
    dto: { providerKey?: string; limit?: number; genres?: string[] },
  ) {
    await this.audit.log({
      actorId: adminId,
      action: 'ADMIN_INGESTION_TRIGGERED',
      entityType: 'IngestionJob',
      metadata: dto,
    });
    const results = await this.ingestion.runIngestion({
      providerKey: dto.providerKey,
      limit: Math.min(200, dto.limit || 40),
      genres: dto.genres,
    });
    await this.cache.del('catalog:landing');
    return results;
  }

  async listReports(status?: ReportStatus) {
    return this.prisma.report.findMany({
      where: status ? { status } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        reporter: { select: { id: true, email: true, profile: { select: { username: true } } } },
        resolvedBy: { select: { id: true, email: true } },
      },
    });
  }

  async resolveReport(
    adminId: string,
    reportId: string,
    dto: { status: ReportStatus; resolution?: string },
  ) {
    const updated = await this.prisma.report.update({
      where: { id: reportId },
      data: {
        status: dto.status,
        resolution: dto.resolution ?? null,
        resolvedById: adminId,
        resolvedAt: new Date(),
      },
    });
    await this.audit.log({
      actorId: adminId,
      action: 'ADMIN_REPORT_UPDATED',
      entityType: 'Report',
      entityId: reportId,
      metadata: dto,
    });
    return updated;
  }

  async listAuditLogs(page = 1, limit = 50) {
    const [items, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          actor: { select: { id: true, email: true, role: true } },
        },
      }),
      this.prisma.auditLog.count(),
    ]);
    return { items, total, page, limit };
  }
}
