import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Role } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { PrismaService } from '../../prisma/prisma.service';

const DEFAULT_ADMIN_EMAIL = 'admin@sonora.app';
const DEFAULT_ADMIN_PASSWORD = 'admin11@sonora.app';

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
      const existing = await this.prisma.user.findUnique({
        where: { email: adminEmail },
        include: {
          profile: true,
          preferences: true,
        },
      });

      if (existing) {
        const passwordMatches = existing.passwordHash
          ? await bcrypt.compare(adminPassword, existing.passwordHash)
          : false;

        const needsUpdate =
          existing.role !== Role.ADMIN ||
          !existing.isActive ||
          !existing.emailVerified ||
          !passwordMatches;

        if (needsUpdate) {
          const updateData: {
            role: Role;
            isActive: boolean;
            emailVerified: boolean;
            passwordHash?: string;
          } = {
            role: Role.ADMIN,
            isActive: true,
            emailVerified: true,
          };

          if (!passwordMatches) {
            updateData.passwordHash = await bcrypt.hash(adminPassword, 12);
          }

          await this.prisma.user.update({
            where: { id: existing.id },
            data: updateData,
          });
        }

        if (!existing.profile) {
          const username = await this.resolveAvailableUsername('tunify_admin');
          await this.prisma.userProfile.create({
            data: {
              userId: existing.id,
              username,
              displayName: 'TUNIFY Admin',
              country: 'KG',
            },
          });
        }

        if (!existing.preferences) {
          await this.prisma.userPreference.create({
            data: {
              userId: existing.id,
              countryCode: 'KG',
              preferredLanguages: ['ky', 'ru', 'en'],
              preferredRegions: ['global', 'kyrgyz', 'kazakh', 'central_asia'],
            },
          });
        }

        this.logger.log(
          `Verified admin account ${adminEmail} (role=ADMIN${needsUpdate ? ', synced' : ''})`,
        );
        return;
      }

      const username = await this.resolveAvailableUsername('tunify_admin');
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

      this.logger.log(`Created admin account ${adminEmail} (role=ADMIN)`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`Failed to ensure admin account ${adminEmail}: ${message}`);
    }
  }
}
