import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Role } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { PrismaService } from '../../prisma/prisma.service';

export const DEFAULT_ADMIN_EMAIL = 'admin@sonora.app';
export const DEFAULT_ADMIN_PASSWORD = 'admin11@sonora.app';
const DEFAULT_ADMIN_USERNAME = 'tunify_admin';

@Injectable()
export class AdminBootstrapService implements OnModuleInit {
  private readonly logger = new Logger(AdminBootstrapService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async onModuleInit() {
    await this.ensureDefaultAdmin();
  }

  private async resolveAvailableUsername(baseUsername: string): Promise<string> {
    const taken = await this.prisma.userProfile.findUnique({
      where: { username: baseUsername },
      select: { id: true },
    });
    if (!taken) return baseUsername;

    const fallback = `${baseUsername}_root`;
    const fallbackTaken = await this.prisma.userProfile.findUnique({
      where: { username: fallback },
      select: { id: true },
    });
    if (!fallbackTaken) return fallback;

    return `${baseUsername}_${Date.now()}`;
  }

  async ensureDefaultAdmin() {
    const adminEmail = (
      this.config.get<string>('ADMIN_EMAIL') || DEFAULT_ADMIN_EMAIL
    )
      .trim()
      .toLowerCase();
    const adminPassword =
      this.config.get<string>('ADMIN_PASSWORD') || DEFAULT_ADMIN_PASSWORD;

    try {
      const matches = await this.prisma.user.findMany({
        where: {
          email: {
            equals: adminEmail,
            mode: 'insensitive',
          },
        },
        include: {
          profile: true,
          preferences: true,
        },
      });

      if (matches.length === 1) {
        const existing = matches[0];
        const passwordMatches = existing.passwordHash
          ? await bcrypt.compare(adminPassword, existing.passwordHash)
          : false;

        const isAlreadyCleanAdmin =
          existing.email === adminEmail &&
          existing.role === Role.ADMIN &&
          existing.isActive &&
          existing.emailVerified &&
          passwordMatches &&
          existing.profile?.username === DEFAULT_ADMIN_USERNAME &&
          Boolean(existing.preferences);

        if (isAlreadyCleanAdmin) {
          this.logger.log(`Verified clean admin account ${adminEmail} (role=ADMIN)`);
          return;
        }
      }

      // Delete any stale / regular-user / misconfigured records for adminEmail (cascades old profile & sessions)
      if (matches.length > 0) {
        await this.prisma.user.deleteMany({
          where: {
            id: { in: matches.map((u) => u.id) },
          },
        });
        this.logger.warn(
          `Removed ${matches.length} stale account(s) for ${adminEmail} before recreating clean ADMIN`,
        );
      }

      const username = await this.resolveAvailableUsername(DEFAULT_ADMIN_USERNAME);
      const passwordHash = await bcrypt.hash(adminPassword, 12);

      await this.prisma.user.create({
        data: {
          email: adminEmail,
          passwordHash,
          role: Role.ADMIN,
          isActive: true,
          emailVerified: true,
          profile: {
            create: {
              username,
              displayName: 'TUNIFY Admin',
              country: 'KG',
            },
          },
          preferences: {
            create: {
              countryCode: 'KG',
              preferredLanguages: ['ky', 'ru', 'en'],
              preferredRegions: ['global', 'kyrgyz', 'kazakh', 'central_asia'],
            },
          },
        },
      });

      this.logger.log(`Created clean admin account ${adminEmail} (role=ADMIN, username=${username})`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`Failed to ensure admin account ${adminEmail}: ${message}`);
    }
  }
}
