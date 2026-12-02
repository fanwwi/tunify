import EmbeddedPostgres from 'embedded-postgres';
import { PrismaClient } from '@prisma/client';
import path from 'path';
import fs from 'fs';

async function main() {
  const dataDir = path.resolve(__dirname, '../.pgdata');
  const pidFile = path.join(dataDir, 'postmaster.pid');

  // Check if stale postmaster.pid exists while postgres isn't running
  if (fs.existsSync(pidFile)) {
    console.log('[AUDIT] Found existing postmaster.pid — checking connection...');
  }

  let pg: EmbeddedPostgres | null = null;
  let startedByUs = false;

  const prisma = new PrismaClient();
  let connected = false;
  try {
    await prisma.$queryRaw`SELECT 1`;
    connected = true;
    console.log('[AUDIT] Connected to already-running PostgreSQL.');
  } catch {
    connected = false;
  }

  if (!connected) {
    if (fs.existsSync(pidFile)) {
      console.log('[AUDIT] Removing stale postmaster.pid before starting embedded PostgreSQL...');
      fs.unlinkSync(pidFile);
    }
    pg = new EmbeddedPostgres({
      databaseDir: dataDir,
      user: 'sonora',
      password: 'sonora_dev_password',
      port: 5432,
      persistent: true,
      initdbFlags: ['-E', 'UTF8', '--locale=C'],
      onLog: () => {},
    });
    await pg.start();
    startedByUs = true;
    console.log('[AUDIT] Started embedded PostgreSQL.');
  }

  try {
    // 1. Inspect foreign keys & dependencies
    const foreignKeys = await prisma.$queryRaw<
      Array<{
        table_name: string;
        column_name: string;
        foreign_table_name: string;
        foreign_column_name: string;
        delete_rule: string;
      }>
    >`
      SELECT
        tc.table_name,
        kcu.column_name,
        ccu.table_name AS foreign_table_name,
        ccu.column_name AS foreign_column_name,
        rc.delete_rule
      FROM information_schema.table_constraints AS tc
      JOIN information_schema.key_column_usage AS kcu
        ON tc.constraint_name = kcu.constraint_name
        AND tc.table_schema = kcu.table_schema
      JOIN information_schema.constraint_column_usage AS ccu
        ON ccu.constraint_name = tc.constraint_name
        AND ccu.table_schema = tc.table_schema
      JOIN information_schema.referential_constraints AS rc
        ON rc.constraint_name = tc.constraint_name
        AND rc.constraint_schema = tc.table_schema
      WHERE tc.constraint_type = 'FOREIGN KEY'
        AND tc.table_schema = 'public'
      ORDER BY tc.table_name, kcu.column_name;
    `;

    // 2. Count all rows across all tables
    const tables = await prisma.$queryRaw<Array<{ tablename: string }>>`
      SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;
    `;

    const tableCounts: Record<string, number> = {};
    const tableDump: Record<string, unknown[]> = {};

    for (const { tablename } of tables) {
      const rows = await prisma.$queryRawUnsafe<unknown[]>(`SELECT * FROM "${tablename}"`);
      tableCounts[tablename] = rows.length;
      tableDump[tablename] = rows;
    }

    // 3. Check track availability breakdown
    let trackBreakdown: unknown[] = [];
    if (tableCounts['tracks'] !== undefined) {
      trackBreakdown = await prisma.$queryRawUnsafe(`
        SELECT playback_availability, source_provider, COUNT(*)::int AS count
        FROM tracks
        GROUP BY playback_availability, source_provider
        ORDER BY count DESC;
      `);
    }

    // 4. Write full backup file
    const backupDir = path.resolve(__dirname, '../backups');
    fs.mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupPath = path.join(backupDir, `pre-tunify-5-backup-${stamp}.json`);

    const backupPayload = {
      createdAt: new Date().toISOString(),
      database: 'sonora',
      tableCounts,
      trackBreakdown,
      foreignKeys,
      data: tableDump,
    };

    fs.writeFileSync(backupPath, JSON.stringify(backupPayload, null, 2), 'utf-8');
    console.log(`[AUDIT] Backup written to: ${backupPath}`);
    console.log('\n=== TABLE COUNTS ===');
    console.table(tableCounts);
    console.log('\n=== TRACK BREAKDOWN ===');
    console.table(trackBreakdown);
    console.log('\n=== TRACK-RELATED FOREIGN KEYS ===');
    console.table(
      foreignKeys.filter(
        (fk) =>
          fk.foreign_table_name === 'tracks' ||
          fk.foreign_table_name === 'albums' ||
          fk.foreign_table_name === 'artists' ||
          fk.table_name.includes('room'),
      ),
    );
  } finally {
    await prisma.$disconnect();
    if (startedByUs && pg) {
      await pg.stop();
      console.log('[AUDIT] Stopped embedded PostgreSQL.');
    }
  }
}

main().catch((err) => {
  console.error('[AUDIT] Failed:', err);
  process.exit(1);
});
