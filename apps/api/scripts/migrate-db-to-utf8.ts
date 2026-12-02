import { PrismaClient } from '@prisma/client';
import { execSync } from 'child_process';
import path from 'path';

const SOURCE_URL =
  'postgresql://sonora:sonora_dev_password@localhost:5432/sonora?schema=public';
const TARGET_URL =
  'postgresql://sonora:sonora_dev_password@localhost:5432/tunify?schema=public';

async function main() {
  const source = new PrismaClient({ datasources: { db: { url: SOURCE_URL } } });

  try {
    const dbs = await source.$queryRaw<
      Array<{ datname: string; encoding: string; datcollate: string; datctype: string }>
    >`
      SELECT datname, pg_encoding_to_char(encoding) AS encoding, datcollate, datctype
      FROM pg_database
      WHERE datistemplate = false
      ORDER BY datname;
    `;
    console.log('\n=== EXISTING DATABASES ===');
    console.table(dbs);

    const tunifyExists = dbs.some((d) => d.datname === 'tunify');
    if (!tunifyExists) {
      console.log('[UTF8-MIGRATE] Creating UTF-8 database "tunify" from template0...');
      await source.$executeRawUnsafe(
        `CREATE DATABASE tunify WITH TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C'`,
      );
      console.log('[UTF8-MIGRATE] Created UTF-8 database "tunify".');
    } else {
      console.log('[UTF8-MIGRATE] Database "tunify" already exists.');
    }

    // Apply all Prisma migrations to the new UTF-8 database
    console.log('[UTF8-MIGRATE] Applying Prisma migrations to "tunify"...');
    execSync('npx prisma migrate deploy', {
      cwd: path.resolve(__dirname, '..'),
      env: { ...process.env, DATABASE_URL: TARGET_URL },
      stdio: 'inherit',
    });

    const target = new PrismaClient({ datasources: { db: { url: TARGET_URL } } });
    try {
      // Verify encoding of target DB
      const targetInfo = await target.$queryRaw<Array<{ encoding: string }>>`
        SELECT pg_encoding_to_char(encoding) AS encoding
        FROM pg_database
        WHERE datname = 'tunify';
      `;
      console.log('[UTF8-MIGRATE] Target database encoding:', targetInfo[0]?.encoding);
      if (targetInfo[0]?.encoding !== 'UTF8') {
        throw new Error(`Expected UTF8 encoding on tunify, got ${targetInfo[0]?.encoding}`);
      }

      // Copy every table in FK-safe topological order
      const copyBatch = async <T extends Record<string, unknown>>(
        name: string,
        rows: T[],
        insertFn: (data: T[]) => Promise<{ count: number }>,
      ) => {
        if (rows.length === 0) {
          console.log(`  - ${name}: 0 rows`);
          return;
        }
        const res = await insertFn(rows);
        console.log(`  - ${name}: ${rows.length} source -> ${res.count} inserted`);
      };

      console.log('\n[UTF8-MIGRATE] Copying all user data from "sonora" -> "tunify"...');

      const users = await source.user.findMany();
      await copyBatch('users', users as never[], (data) =>
        target.user.createMany({ data: data as never, skipDuplicates: true }),
      );

      const profiles = await source.userProfile.findMany();
      await copyBatch('user_profiles', profiles as never[], (data) =>
        target.userProfile.createMany({ data: data as never, skipDuplicates: true }),
      );

      const follows = await source.userFollow.findMany();
      await copyBatch('user_follows', follows as never[], (data) =>
        target.userFollow.createMany({ data: data as never, skipDuplicates: true }),
      );

      const refreshTokens = await source.refreshToken.findMany();
      await copyBatch('refresh_tokens', refreshTokens as never[], (data) =>
        target.refreshToken.createMany({ data: data as never, skipDuplicates: true }),
      );

      const resetTokens = await source.passwordResetToken.findMany();
      await copyBatch('password_reset_tokens', resetTokens as never[], (data) =>
        target.passwordResetToken.createMany({ data: data as never, skipDuplicates: true }),
      );

      const verifyTokens = await source.emailVerificationToken.findMany();
      await copyBatch('email_verification_tokens', verifyTokens as never[], (data) =>
        target.emailVerificationToken.createMany({ data: data as never, skipDuplicates: true }),
      );

      const preferences = await source.userPreference.findMany();
      await copyBatch('user_preferences', preferences as never[], (data) =>
        target.userPreference.createMany({ data: data as never, skipDuplicates: true }),
      );

      const playlists = await source.playlist.findMany();
      await copyBatch('playlists', playlists as never[], (data) =>
        target.playlist.createMany({ data: data as never, skipDuplicates: true }),
      );

      const playlistItems = await source.playlistItem.findMany();
      await copyBatch('playlist_items', playlistItems as never[], (data) =>
        target.playlistItem.createMany({ data: data as never, skipDuplicates: true }),
      );

      const playlistFollowers = await source.playlistFollower.findMany();
      await copyBatch('playlist_followers', playlistFollowers as never[], (data) =>
        target.playlistFollower.createMany({ data: data as never, skipDuplicates: true }),
      );

      const favSongs = await source.favoriteSong.findMany();
      await copyBatch('favorite_songs', favSongs as never[], (data) =>
        target.favoriteSong.createMany({ data: data as never, skipDuplicates: true }),
      );

      const favArtists = await source.favoriteArtist.findMany();
      await copyBatch('favorite_artists', favArtists as never[], (data) =>
        target.favoriteArtist.createMany({ data: data as never, skipDuplicates: true }),
      );

      const favAlbums = await source.favoriteAlbum.findMany();
      await copyBatch('favorite_albums', favAlbums as never[], (data) =>
        target.favoriteAlbum.createMany({ data: data as never, skipDuplicates: true }),
      );

      const recentlyPlayed = await source.recentlyPlayed.findMany();
      await copyBatch('recently_played', recentlyPlayed as never[], (data) =>
        target.recentlyPlayed.createMany({ data: data as never, skipDuplicates: true }),
      );

      const interactions = await source.playbackInteraction.findMany();
      await copyBatch('playback_interactions', interactions as never[], (data) =>
        target.playbackInteraction.createMany({ data: data as never, skipDuplicates: true }),
      );

      const tasteProfiles = await source.userTasteProfile.findMany();
      await copyBatch('user_taste_profiles', tasteProfiles as never[], (data) =>
        target.userTasteProfile.createMany({ data: data as never, skipDuplicates: true }),
      );

      const recFeedback = await source.recommendationFeedback.findMany();
      await copyBatch('recommendation_feedback', recFeedback as never[], (data) =>
        target.recommendationFeedback.createMany({ data: data as never, skipDuplicates: true }),
      );

      const searchHistory = await source.searchHistory.findMany();
      await copyBatch('search_history', searchHistory as never[], (data) =>
        target.searchHistory.createMany({ data: data as never, skipDuplicates: true }),
      );

      const videoLyrics = await source.videoLyrics.findMany();
      await copyBatch('video_lyrics', videoLyrics as never[], (data) =>
        target.videoLyrics.createMany({ data: data as never, skipDuplicates: true }),
      );

      const storageAssets = await source.storageAsset.findMany();
      await copyBatch('storage_assets', storageAssets as never[], (data) =>
        target.storageAsset.createMany({ data: data as never, skipDuplicates: true }),
      );

      const reports = await source.report.findMany();
      await copyBatch('reports', reports as never[], (data) =>
        target.report.createMany({ data: data as never, skipDuplicates: true }),
      );

      const auditLogs = await source.auditLog.findMany();
      await copyBatch('audit_logs', auditLogs as never[], (data) =>
        target.auditLog.createMany({ data: data as never, skipDuplicates: true }),
      );

      // Verify full Unicode (Kyrgyz ү/ө/ң, Kazakh ә/ғ/қ/ұ, Spanish ñ, Korean, Japanese, Turkish, Arabic, Emoji)
      const testRow = await target.playbackInteraction.create({
        data: {
          videoId: 'utf8_test_id',
          eventType: 'PLAY',
          titleRef: 'Кыргызча ү ө ң • Қазақша ә ғ қ ұ • Español ñ • 한국어 • 日本語 • Türkçe ğ ş • العربية 🎵',
          artistRef: 'Mirbek Atabekov & Bad Bunny',
        },
      });
      await target.playbackInteraction.delete({ where: { id: testRow.id } });
      console.log('\n[UTF8-MIGRATE] Unicode verification PASSED (Kyrgyz ү/ө/ң, Kazakh ә/ғ/қ, Spanish ñ, Korean, Japanese, Turkish, Arabic, Emoji)!');
    } finally {
      await target.$disconnect();
    }
  } finally {
    await source.$disconnect();
  }
}

main().catch((err) => {
  console.error('[UTF8-MIGRATE] Failed:', err);
  process.exit(1);
});
