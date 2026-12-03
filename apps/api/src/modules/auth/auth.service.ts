import {
  Injectable,
  ConflictException,
  UnauthorizedException,
  BadRequestException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { Role } from '@prisma/client';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  RegisterDto,
  LoginDto,
  ForgotPasswordDto,
  ResetPasswordDto,
  ChangePasswordDto,
  VerifyEmailDto,
} from './dto/auth.dto';
import { slugify } from '../../common/utils/slug.util';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  private async issueTokens(
    user: { id: string; email: string; role: Role },
    meta?: { ipAddress?: string; userAgent?: string; familyId?: string; rememberMe?: boolean },
  ) {
    const accessSecret = this.config.get<string>(
      'JWT_ACCESS_SECRET',
      'sonora-dev-access-secret-key-at-least-32-characters-long',
    );
    const accessExpiresIn = this.config.get<string>('JWT_ACCESS_EXPIRES_IN', '15m');

    const accessToken = await this.jwt.signAsync(
      { sub: user.id, email: user.email, role: user.role },
      { secret: accessSecret, expiresIn: accessExpiresIn as never },
    );

    const refreshToken = crypto.randomBytes(48).toString('base64url');
    const tokenHash = this.hashToken(refreshToken);
    const familyId = meta?.familyId || crypto.randomUUID();
    const rememberMe = meta?.rememberMe ?? true;
    const ttlDays = rememberMe ? 30 : 7;
    const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);

    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash,
        familyId,
        userAgent: meta?.userAgent?.slice(0, 250) ?? null,
        ipAddress: meta?.ipAddress ?? null,
        expiresAt,
      },
    });

    return { accessToken, refreshToken, expiresAt, ttlDays };
  }

  private formatUser(user: {
    id: string;
    email: string;
    role: Role;
    isActive: boolean;
    emailVerified?: boolean;
    createdAt: Date;
    profile?: {
      username: string;
      displayName: string;
      bio: string | null;
      avatarUrl: string | null;
      country: string | null;
    } | null;
  }) {
    return {
      id: user.id,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
      emailVerified: Boolean(user.emailVerified),
      createdAt: user.createdAt,
      profile: user.profile ?? null,
    };
  }

  private getConfiguredAdminEmail(): string {
    return (this.config.get<string>('ADMIN_EMAIL') || 'admin@sonora.app')
      .trim()
      .toLowerCase();
  }

  async register(dto: RegisterDto, meta?: { ipAddress?: string; userAgent?: string }) {
    if (dto.confirmPassword !== undefined && dto.confirmPassword !== dto.password) {
      throw new BadRequestException('Passwords do not match');
    }

    const email = dto.email.trim().toLowerCase();
    const username = dto.username.trim().toLowerCase();

    if (email === this.getConfiguredAdminEmail()) {
      throw new ConflictException('An account with this email already exists');
    }

    const existingEmail = await this.prisma.user.findUnique({ where: { email } });
    if (existingEmail) {
      throw new ConflictException('An account with this email already exists');
    }

    const existingUsername = await this.prisma.userProfile.findUnique({
      where: { username },
    });
    if (existingUsername) {
      throw new ConflictException('This username is already taken');
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);

    const user = await this.prisma.user.create({
      data: {
        email,
        passwordHash,
        role: Role.USER,
        emailVerified: false,
        lastLoginAt: new Date(),
        profile: {
          create: {
            username,
            displayName: dto.displayName.trim(),
          },
        },
        preferences: {
          create: {},
        },
      },
      include: {
        profile: true,
      },
    });

    // Generate email verification token
    const rawVerifyToken = crypto.randomBytes(24).toString('hex');
    await this.prisma.emailVerificationToken.create({
      data: {
        userId: user.id,
        tokenHash: this.hashToken(rawVerifyToken),
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    });

    const tokens = await this.issueTokens(user, { ...meta, rememberMe: true });
    await this.audit.log({
      actorId: user.id,
      action: 'AUTH_REGISTER',
      entityType: 'User',
      entityId: user.id,
      ipAddress: meta?.ipAddress,
    });

    const isDev = this.config.get<string>('NODE_ENV') !== 'production';
    return {
      user: this.formatUser(user),
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      ttlDays: tokens.ttlDays,
      ...(isDev ? { devVerificationToken: rawVerifyToken } : {}),
    };
  }

  async login(dto: LoginDto, meta?: { ipAddress?: string; userAgent?: string }) {
    const rawIdentifier = (dto.identifier || dto.email || '').trim().toLowerCase();
    if (!rawIdentifier) {
      throw new BadRequestException('Email or username is required');
    }

    const isEmail = rawIdentifier.includes('@');
    const user = isEmail
      ? await this.prisma.user.findFirst({
          where: { email: { equals: rawIdentifier, mode: 'insensitive' } },
          include: {
            profile: true,
          },
        })
      : await this.prisma.user.findFirst({
          where: { profile: { username: rawIdentifier } },
          include: {
            profile: true,
          },
        });

    if (!user || !user.passwordHash) {
      throw new UnauthorizedException('Invalid email/username or password');
    }
    if (!user.isActive) {
      throw new UnauthorizedException('Account has been suspended');
    }

    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Invalid email/username or password');
    }

    const isConfiguredAdmin = user.email.toLowerCase() === this.getConfiguredAdminEmail();
    if (isConfiguredAdmin && user.role !== Role.ADMIN) {
      user.role = Role.ADMIN;
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        lastLoginAt: new Date(),
        ...(isConfiguredAdmin ? { role: Role.ADMIN, emailVerified: true } : {}),
      },
    });

    const tokens = await this.issueTokens(user, {
      ...meta,
      rememberMe: dto.rememberMe ?? true,
    });
    await this.audit.log({
      actorId: user.id,
      action: 'AUTH_LOGIN',
      entityType: 'User',
      entityId: user.id,
      ipAddress: meta?.ipAddress,
    });

    return {
      user: this.formatUser(user),
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      ttlDays: tokens.ttlDays,
    };
  }

  async refresh(refreshToken: string, meta?: { ipAddress?: string; userAgent?: string }) {
    if (!refreshToken) {
      throw new UnauthorizedException('Refresh token missing');
    }
    const tokenHash = this.hashToken(refreshToken);
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: {
            profile: true,
          },
        },
      },
    });

    if (!stored) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    // Refresh token reuse detection — revoke entire token family
    if (stored.revokedAt) {
      await this.prisma.refreshToken.updateMany({
        where: { familyId: stored.familyId },
        data: { revokedAt: new Date() },
      });
      await this.audit.log({
        actorId: stored.userId,
        action: 'AUTH_REFRESH_REUSE_DETECTED',
        entityType: 'RefreshToken',
        entityId: stored.id,
        metadata: { familyId: stored.familyId },
        ipAddress: meta?.ipAddress,
      });
      throw new UnauthorizedException('Refresh token reuse detected. Please log in again.');
    }

    if (stored.expiresAt < new Date() || !stored.user.isActive) {
      throw new UnauthorizedException('Refresh token expired or user inactive');
    }

    await this.prisma.refreshToken.update({
      where: { id: stored.id },
      data: { revokedAt: new Date() },
    });

    const originalSpanDays =
      (stored.expiresAt.getTime() - stored.createdAt.getTime()) / (24 * 60 * 60 * 1000);
    const tokens = await this.issueTokens(stored.user, {
      ...meta,
      familyId: stored.familyId,
      rememberMe: originalSpanDays > 10,
    });

    return {
      user: this.formatUser(stored.user),
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      ttlDays: tokens.ttlDays,
    };
  }

  async logout(refreshToken?: string, userId?: string) {
    if (refreshToken) {
      const tokenHash = this.hashToken(refreshToken);
      await this.prisma.refreshToken.updateMany({
        where: { tokenHash },
        data: { revokedAt: new Date() },
      });
    } else if (userId) {
      await this.prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    return { success: true };
  }

  async logoutAll(userId: string, meta?: { ipAddress?: string }) {
    const result = await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await this.audit.log({
      actorId: userId,
      action: 'AUTH_LOGOUT_ALL',
      entityType: 'User',
      entityId: userId,
      metadata: { revokedSessions: result.count },
      ipAddress: meta?.ipAddress,
    });
    return { success: true, revokedSessions: result.count };
  }

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        profile: true,
        preferences: true,
        _count: {
          select: {
            favoriteSongs: true,
            favoriteArtists: true,
            playlists: true,
            followers: true,
            followingUsers: true,
          },
        },
      },
    });
    if (!user) throw new UnauthorizedException('User not found');
    return {
      ...this.formatUser(user),
      preferences: user.preferences,
      counts: {
        likedTracks: user._count.favoriteSongs,
        favoriteSongs: user._count.favoriteSongs,
        favoriteArtists: user._count.favoriteArtists,
        playlists: user._count.playlists,
        followers: user._count.followers,
        followingUsers: user._count.followingUsers,
      },
    };
  }

  async requestEmailVerification(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');
    if (user.emailVerified) {
      return { verified: true, message: 'Email is already verified' };
    }

    const rawToken = crypto.randomBytes(24).toString('hex');
    await this.prisma.emailVerificationToken.create({
      data: {
        userId: user.id,
        tokenHash: this.hashToken(rawToken),
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    });

    const isDev = this.config.get<string>('NODE_ENV') !== 'production';
    return {
      verified: false,
      message: 'Verification token generated.',
      ...(isDev ? { devVerificationToken: rawToken } : {}),
    };
  }

  async verifyEmail(dto: VerifyEmailDto) {
    const tokenHash = this.hashToken(dto.token);
    const record = await this.prisma.emailVerificationToken.findUnique({
      where: { tokenHash },
    });

    if (!record || record.usedAt || record.expiresAt < new Date()) {
      throw new BadRequestException('Invalid or expired verification token');
    }

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: record.userId },
        data: { emailVerified: true },
      }),
      this.prisma.emailVerificationToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      }),
    ]);

    await this.audit.log({
      actorId: record.userId,
      action: 'AUTH_EMAIL_VERIFIED',
      entityType: 'User',
      entityId: record.userId,
    });

    return { verified: true, message: 'Email verified successfully' };
  }

  async listSessions(userId: string, currentRefreshToken?: string) {
    const currentHash = currentRefreshToken ? this.hashToken(currentRefreshToken) : null;
    const rows = await this.prisma.refreshToken.findMany({
      where: {
        userId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: {
        id: true,
        tokenHash: true,
        userAgent: true,
        ipAddress: true,
        createdAt: true,
        expiresAt: true,
      },
    });

    return rows.map((r) => ({
      id: r.id,
      userAgent: r.userAgent || 'Unknown device',
      ipAddress: r.ipAddress || 'Unknown IP',
      createdAt: r.createdAt,
      expiresAt: r.expiresAt,
      isCurrent: currentHash ? r.tokenHash === currentHash : false,
    }));
  }

  async revokeSession(userId: string, sessionId: string) {
    await this.prisma.refreshToken.updateMany({
      where: { id: sessionId, userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { revoked: true };
  }

  async revokeOtherSessions(userId: string, currentRefreshToken?: string) {
    const currentHash = currentRefreshToken ? this.hashToken(currentRefreshToken) : null;
    await this.prisma.refreshToken.updateMany({
      where: {
        userId,
        revokedAt: null,
        ...(currentHash ? { tokenHash: { not: currentHash } } : {}),
      },
      data: { revokedAt: new Date() },
    });
    return { revokedAllOthers: true };
  }

  async forgotPassword(dto: ForgotPasswordDto) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });

    if (!user) {
      return {
        message: 'If an account exists for that email, a password reset link has been generated.',
      };
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = this.hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

    await this.prisma.passwordResetToken.create({
      data: { userId: user.id, tokenHash, expiresAt },
    });

    await this.audit.log({
      actorId: user.id,
      action: 'AUTH_PASSWORD_RESET_REQUESTED',
      entityType: 'User',
      entityId: user.id,
    });

    this.logger.log(`Password reset token generated for ${email}`);

    const isDev = this.config.get<string>('NODE_ENV') !== 'production';
    return {
      message: 'If an account exists for that email, a password reset link has been generated.',
      ...(isDev ? { devResetToken: rawToken } : {}),
    };
  }

  async resetPassword(dto: ResetPasswordDto) {
    const tokenHash = this.hashToken(dto.token);
    const record = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash },
    });

    if (!record || record.usedAt || record.expiresAt < new Date()) {
      throw new BadRequestException('Invalid or expired password reset token');
    }

    const passwordHash = await bcrypt.hash(dto.newPassword, 12);

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: record.userId },
        data: { passwordHash },
      }),
      this.prisma.passwordResetToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    await this.audit.log({
      actorId: record.userId,
      action: 'AUTH_PASSWORD_RESET_COMPLETED',
      entityType: 'User',
      entityId: record.userId,
    });

    return { success: true, message: 'Password updated successfully' };
  }

  async changePassword(userId: string, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.passwordHash) {
      throw new BadRequestException('Password login not configured for this account');
    }

    const valid = await bcrypt.compare(dto.currentPassword, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    const passwordHash = await bcrypt.hash(dto.newPassword, 12);
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash },
    });

    await this.audit.log({
      actorId: userId,
      action: 'AUTH_PASSWORD_CHANGED',
      entityType: 'User',
      entityId: userId,
    });

    return { success: true };
  }

  async handleGoogleLogin(
    googleUser: { googleId: string; email?: string; displayName: string; avatarUrl?: string },
    meta?: { ipAddress?: string; userAgent?: string },
  ) {
    if (!googleUser.email) {
      throw new BadRequestException('Google account did not provide an email address');
    }
    const email = googleUser.email.toLowerCase();

    let user = await this.prisma.user.findFirst({
      where: { OR: [{ googleId: googleUser.googleId }, { email }] },
      include: {
        profile: true,
      },
    });

    if (!user) {
      const username = slugify(googleUser.displayName, true).replace(/-/g, '_').slice(0, 28);
      user = await this.prisma.user.create({
        data: {
          email,
          googleId: googleUser.googleId,
          role: Role.USER,
          emailVerified: true,
          lastLoginAt: new Date(),
          profile: {
            create: {
              username,
              displayName: googleUser.displayName,
              avatarUrl: googleUser.avatarUrl,
            },
          },
          preferences: { create: {} },
        },
        include: {
          profile: true,
        },
      });
    } else if (!user.googleId) {
      user = await this.prisma.user.update({
        where: { id: user.id },
        data: { googleId: googleUser.googleId, emailVerified: true, lastLoginAt: new Date() },
        include: {
          profile: true,
        },
      });
    }

    const tokens = await this.issueTokens(user, { ...meta, rememberMe: true });
    return {
      user: this.formatUser(user),
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      ttlDays: tokens.ttlDays,
    };
  }

  isGoogleEnabled(): boolean {
    return Boolean(
      this.config.get<string>('GOOGLE_CLIENT_ID') &&
        this.config.get<string>('GOOGLE_CLIENT_SECRET'),
    );
  }
}
