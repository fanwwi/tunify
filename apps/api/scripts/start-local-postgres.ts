import EmbeddedPostgres from 'embedded-postgres';
import path from 'path';
import fs from 'fs';

async function main() {
  const dataDir = path.resolve(__dirname, '../.pgdata');
  const alreadyInitialized = fs.existsSync(path.join(dataDir, 'PG_VERSION'));

  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: 'sonora',
    password: 'sonora_dev_password',
    port: 5432,
    persistent: true,
    initdbFlags: ['-E', 'UTF8', '--locale=C'],
    onLog: () => {},
  });

  if (!alreadyInitialized) {
    console.log('[SONORA-PG] Initializing local PostgreSQL cluster at', dataDir);
    await pg.initialise();
  }

  console.log('[SONORA-PG] Starting local PostgreSQL on port 5432...');
  await pg.start();

  try {
    await pg.createDatabase('tunify');
    console.log('[TUNIFY-PG] Created UTF-8 database "tunify"');
  } catch {
    console.log('[TUNIFY-PG] Database "tunify" already exists');
  }

  console.log('[TUNIFY-PG] PostgreSQL is ready: postgresql://sonora:sonora_dev_password@localhost:5432/tunify');

  const shutdown = async () => {
    console.log('\n[SONORA-PG] Stopping PostgreSQL...');
    await pg.stop();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[SONORA-PG] Failed to start:', err);
  process.exit(1);
});
