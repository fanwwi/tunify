import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { ReportTargetType, Role } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { PrismaService } from '../../prisma/prisma.service';
import { CacheService } from '../../cache/cache.service';
import { CacheInvalidatorService } from '../../cache/cache-invalidator.service';
import { CACHE_TTL, UserCacheKeys } from '../../cache/cache.constants';
import { StorageService } from '../../storage/storage.service';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
    private readonly cache: CacheService,
    private readonly invalidator: CacheInvalidatorService,
  ) {}

  async getPublicProfile(username: string, viewerId?: string) {
    const profile = await this.prisma.userProfile.findUnique({
      where: { username: username.toLowerCase() },
      include: {
        user: {
          select: {
            id: true,
            role: true,
            createdAt: true,
            preferences: {
              select: { favoriteGenres: true, countryCode: true, preferredLanguages: true },
            },
            playlists: {
              where: { isPublic: true },
              orderBy: { updatedAt: 'desc' },
              take: 12,
              include: {
                _count: { select: { items: true, followers: true } },
              },
            },
            favoriteArtists: {
              take: 12,
              orderBy: { createdAt: 'desc' },
            },
            _count: {
              select: {
                followers: true,
                followingUsers: true,
                favoriteSongs: true,
                playlists: true,
                recentlyPlayed: true,
              },
            },
          },
        },
      },
    });

    if (!profile) {
      throw new NotFoundException('User profile not found');
    }

    let isFollowing = false;
    if (viewerId && viewerId !== profile.userId) {
      const follow = await this.prisma.userFollow.findUnique({
        where: {
          followerId_followingId: {
            followerId: viewerId,
            followingId: profile.userId,
          },
        },
      });
      isFollowing = Boolean(follow);
    }

    return {
      userId: profile.userId,
      username: profile.username,
      displayName: profile.displayName,
      bio: profile.bio,
      avatarUrl: profile.avatarUrl,
      bannerUrl: profile.bannerUrl,
      country: profile.country,
      website: profile.website,
      isPublic: profile.isPublic,
      role: profile.user.role,
      joinedAt: profile.user.createdAt,
      isFollowing,
      counts: {
        followers: profile.user._count.followers,
        followingUsers: profile.user._count.followingUsers,
        likedTracks: profile.user._count.favoriteSongs,
        playlists: profile.user._count.playlists,
        listeningHistory: profile.user._count.recentlyPlayed,
      },
      favoriteGenres: profile.user.preferences?.favoriteGenres || [],
      favoriteArtists: profile.user.favoriteArtists,
      publicPlaylists: profile.user.playlists,
    };
  }

  async updateProfile(
    userId: string,
    data: {
      username?: string;
      displayName?: string;
      bio?: string;
      country?: string;
      website?: string;
      isPublic?: boolean;
    },
  ) {
    if (data.username) {
      const normalized = data.username.trim().toLowerCase();
      const existing = await this.prisma.userProfile.findUnique({
        where: { username: normalized },
      });
      if (existing && existing.userId !== userId) {
        throw new ConflictException('Username is already taken');
      }
      data.username = normalized;
    }

    return this.prisma.userProfile.update({
      where: { userId },
      data: {
        username: data.username,
        displayName: data.displayName?.trim(),
        bio: data.bio,
        country: data.country,
        website: data.website,
        isPublic: data.isPublic,
      },
    });
  }

  async uploadAvatar(userId: string, file: Express.Multer.File) {
    const asset = await this.storage.uploadFile({
      file,
      folder: 'avatars',
      kind: 'image',
      uploadedById: userId,
    });

    const profile = await this.prisma.userProfile.update({
      where: { userId },
      data: { avatarUrl: asset.url },
    });

    return { avatarUrl: asset.url, profile };
  }

  async getPreferences(userId: string) {
    const { value } = await this.cache.getOrSet({
      key: UserCacheKeys.preferences(userId),
      namespace: 'user',
      ttlSeconds: CACHE_TTL.USER_PREFERENCES,
      loader: () =>
        this.prisma.userPreference.upsert({
          where: { userId },
          update: {},
          create: { userId },
        }),
    });
    return value;
  }

  async updatePreferences(
    userId: string,
    data: {
      countryCode?: string;
      preferredLanguages?: string[];
      preferredRegions?: string[];
      favoriteGenres?: string[];
      explicitFilter?: boolean;
      autoplay?: boolean;
      volume?: number;
      repeatMode?: string;
      shuffle?: boolean;
      smartShuffleMode?: string;
    },
  ) {
    const updated = await this.prisma.userPreference.upsert({
      where: { userId },
      update: data,
      create: { userId, ...data },
    });
    await this.invalidator.onPreferencesChanged(userId);
    return updated;
  }

  async toggleFollowUser(followerId: string, targetUserId: string) {
    if (followerId === targetUserId) {
      throw new BadRequestException('You cannot follow yourself');
    }
    const target = await this.prisma.user.findUnique({ where: { id: targetUserId } });
    if (!target) throw new NotFoundException('Target user not found');

    const existing = await this.prisma.userFollow.findUnique({
      where: {
        followerId_followingId: { followerId, followingId: targetUserId },
      },
    });

    if (existing) {
      await this.prisma.userFollow.delete({ where: { id: existing.id } });
      return { following: false };
    }

    await this.prisma.userFollow.create({
      data: { followerId, followingId: targetUserId },
    });
    return { following: true };
  }

  async createReport(
    reporterId: string,
    dto: { targetType: ReportTargetType; targetId: string; reason: string; details?: string },
  ) {
    const report = await this.prisma.report.create({
      data: {
        reporterId,
        targetType: dto.targetType,
        targetId: dto.targetId,
        reason: dto.reason,
        details: dto.details,
      },
    });
    await this.audit.log({
      actorId: reporterId,
      action: 'REPORT_CREATED',
      entityType: dto.targetType,
      entityId: dto.targetId,
      metadata: { reason: dto.reason },
    });
    return report;
  }

  async deleteAccount(userId: string, password?: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');

    if (user.role === Role.ADMIN) {
      const adminCount = await this.prisma.user.count({ where: { role: Role.ADMIN } });
      if (adminCount <= 1) {
        throw new ForbiddenException('The sole administrator account cannot be deleted');
      }
    }

    if (user.passwordHash) {
      if (!password) {
        throw new BadRequestException('Please enter your password to confirm account deletion');
      }
      const valid = await bcrypt.compare(password, user.passwordHash);
      if (!valid) {
        throw new UnauthorizedException('Password is incorrect');
      }
    }

    await this.audit.log({
      actorId: userId,
      action: 'USER_ACCOUNT_DELETED',
      entityType: 'User',
      entityId: userId,
      metadata: { email: user.email },
    });

    await this.prisma.user.delete({ where: { id: userId } });
    return { deleted: true };
  }
}
