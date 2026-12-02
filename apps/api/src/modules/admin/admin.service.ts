import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ContentStatus, ReportStatus, Role } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CacheService } from '../../cache/cache.service';
import { CacheInvalidatorService } from '../../cache/cache-invalidator.service';
import { YouTubeService } from '../youtube/youtube.service';

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly cache: CacheService,
    private readonly invalidator: CacheInvalidatorService,
    private readonly youtube: YouTubeService,
  ) {}

  async getPlatformAnalytics() {
    const [
      usersCount,
      playlistsCount,
      favoriteSongsCount,
      favoriteArtistsCount,
      recentlyPlayedCount,
      publishedLyricsCount,
      pendingLyricsCount,
      openReportsCount,
      storageAgg,
      youtubeQuota,
      cacheAnalytics,
    ] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.playlist.count(),
      this.prisma.favoriteSong.count(),
      this.prisma.favoriteArtist.count(),
      this.prisma.recentlyPlayed.count(),
      this.prisma.videoLyrics.count({ where: { status: ContentStatus.PUBLISHED } }),
      this.prisma.videoLyrics.count({ where: { status: ContentStatus.PENDING_APPROVAL } }),
      this.prisma.report.count({ where: { status: ReportStatus.OPEN } }),
      this.prisma.storageAsset.aggregate({ _sum: { sizeBytes: true }, _count: true }),
      this.youtube.getQuotaStatus(),
      this.cache.getAnalytics(),
    ]);

    return {
      totals: {
        users: usersCount,
        playlists: playlistsCount,
        favoriteSongs: favoriteSongsCount,
        favoriteArtists: favoriteArtistsCount,
        listeningEvents: recentlyPlayedCount,
        publishedLyrics: publishedLyricsCount,
        pendingLyrics: pendingLyricsCount,
        openReports: openReportsCount,
        storageAssets: storageAgg._count,
        storageBytes: storageAgg._sum.sizeBytes ?? 0,
      },
      // Real observed Google API telemetry (never fabricated official Google quota remaining)
      googleApiTelemetry: {
        serverKeyConfigured: youtubeQuota.configured,
        dateKey: youtubeQuota.dateKey,
        requestsSentToday: youtubeQuota.requestsToday,
        estimatedUnitsSentToday: youtubeQuota.unitsUsed,
        searchListCallsToday: youtubeQuota.searchQueriesUsed,
        errors429Today: youtubeQuota.errors429Today,
        quotaExhaustedToday: youtubeQuota.quotaExhaustedToday,
        last429At: youtubeQuota.last429At,
        methodBreakdown: youtubeQuota.methodBreakdown,
        resetScheduleNote: youtubeQuota.quotaResetNote,
      },
      // TUNIFY's own internal safety guardrails (distinct from Google's official quota)
      tunifyInternalLimits: {
        configuredDailyBudget: youtubeQuota.dailyLimit,
        safeSoftLimitUnits: youtubeQuota.softLimit,
        safeSearchQueriesPerDayCap: youtubeQuota.searchQueriesLimit,
        internalSearchBudgetRemaining: youtubeQuota.searchQueriesRemaining,
        internalUnitsBudgetRemaining: youtubeQuota.remainingUnits,
        softLimitActive: youtubeQuota.softLimitReached,
      },
      youtubeQuota,
      cacheAnalytics,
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
          _count: { select: { playlists: true, favoriteSongs: true, recentlyPlayed: true } },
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

    // Enforce strict Single-Admin policy:
    // 1) Never allow promoting a second user to ADMIN.
    // 2) Never allow demoting or deactivating the sole ADMIN account.
    if (dto.role === Role.ADMIN && user.role !== Role.ADMIN) {
      const existingAdmins = await this.prisma.user.count({ where: { role: Role.ADMIN } });
      if (existingAdmins >= 1) {
        throw new ForbiddenException('Only one administrator account is permitted in TUNIFY');
      }
    }
    if (
      user.role === Role.ADMIN &&
      ((dto.role !== undefined && dto.role !== Role.ADMIN) || dto.isActive === false)
    ) {
      const existingAdmins = await this.prisma.user.count({ where: { role: Role.ADMIN } });
      if (existingAdmins <= 1) {
        throw new ForbiddenException('Cannot demote or deactivate the sole administrator account');
      }
    }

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

  async listPlaylists(page = 1, limit = 30) {
    const [items, total] = await Promise.all([
      this.prisma.playlist.findMany({
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          owner: { select: { id: true, email: true, profile: { select: { username: true } } } },
          _count: { select: { items: true, followers: true } },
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

  async clearCacheScope(
    adminId: string,
    scope: 'search' | 'discovery' | 'recommendations' | 'expired' | 'public',
  ) {
    let clearedEntries = 0;
    if (scope === 'search') {
      clearedEntries = await this.invalidator.clearSearchCache();
    } else if (scope === 'discovery') {
      clearedEntries = await this.invalidator.clearDiscoveryCache();
    } else if (scope === 'recommendations') {
      clearedEntries = await this.invalidator.clearRecommendationCache();
    } else if (scope === 'expired') {
      clearedEntries = await this.invalidator.clearExpiredCache();
    } else {
      clearedEntries = await this.invalidator.clearAllPublicCache();
    }

    await this.audit.log({
      actorId: adminId,
      action: `ADMIN_CACHE_CLEARED_${scope.toUpperCase()}`,
      entityType: 'Cache',
      metadata: { scope, clearedEntries },
    });
    return { cleared: true, scope, clearedEntries };
  }
}
