import { PrismaClient, Role } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

/**
 * TUNIFY 5.0 Non-Destructive Seed
 * Ensures core demo/admin accounts exist without ever touching or overwriting
 * real user accounts, favorites, playlists, or creating a YouTube catalog mirror.
 */
async function main() {
  console.log('[TUNIFY 5.0 SEED] Ensuring default accounts exist...');

  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@sonora.app').trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || 'admin11@sonora.app';
  const adminPasswordHash = await bcrypt.hash(adminPassword, 12);
  await prisma.user.upsert({
    where: { email: adminEmail },
    update: {
      passwordHash: adminPasswordHash,
      role: Role.ADMIN,
      isActive: true,
      emailVerified: true,
    },
    create: {
      email: adminEmail,
      passwordHash: adminPasswordHash,
      role: Role.ADMIN,
      isActive: true,
      emailVerified: true,
      profile: {
        create: {
          username: 'tunify_admin',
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

  const demoPasswordHash = await bcrypt.hash('Demo1234!', 12);
  await prisma.user.upsert({
    where: { email: 'demo@sonora.app' },
    update: {},
    create: {
      email: 'demo@sonora.app',
      passwordHash: demoPasswordHash,
      role: Role.USER,
      emailVerified: true,
      profile: {
        create: {
          username: 'demo_listener',
          displayName: 'Demo Listener',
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

  console.log('[TUNIFY 5.0 SEED] Completed safely.');
}

main()
  .catch((err) => {
    console.error('[TUNIFY 5.0 SEED] Error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
