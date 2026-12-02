import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const p = new PrismaClient();

async function main() {
  const bySource = await p.track.groupBy({
    by: ['sourceProvider', 'playbackAvailability', 'status'],
    _count: true,
  });
  const sampleIA = await p.track.findMany({
    where: { sourceProvider: 'internet_archive' },
    take: 25,
    select: {
      id: true,
      title: true,
      duration: true,
      audioUrl: true,
      artist: { select: { name: true } },
    },
  });
  const localTracks = await p.track.findMany({
    where: { sourceProvider: 'artist_upload' },
    select: { id: true, title: true, storageKey: true },
  });

  console.log('=== CURRENT DB AUDIT ===');
  console.log('BY SOURCE:', JSON.stringify(bySource, null, 2));
  console.log('LOCAL TRACKS:', JSON.stringify(localTracks, null, 2));
  console.log('SAMPLE IA TRACKS (first 25):');
  for (const t of sampleIA) {
    console.log(`  - [${t.duration}s] "${t.title}" by ${t.artist.name}`);
  }

  console.log('\n=== PROBING AUDIUS FULL-TRACK STREAMING API ===');
  const audius = await fetch('https://api.audius.co/v1/tracks/trending?app_name=SONORA&limit=5')
    .then((r) => r.json())
    .catch((e) => ({ err: (e as Error).message }));

  if (audius?.data?.length) {
    for (const t of audius.data) {
      const streamUrl = `https://api.audius.co/v1/tracks/${t.id}/stream?app_name=SONORA`;
      const head = await fetch(streamUrl, { method: 'HEAD', redirect: 'follow' }).catch(() => null);
      console.log(
        `  [AUDIUS] "${t.title}" by ${t.user?.name} (${t.duration}s, genre=${t.genre}, streamable=${t.is_streamable}) -> HTTP ${head?.status} content-type=${head?.headers.get('content-type')} content-length=${head?.headers.get('content-length')}`,
      );
    }
  } else {
    console.log('  AUDIUS RESULT:', audius);
  }

  console.log('\n=== PROBING LRCLIB API ===');
  const lrc = await fetch('https://lrclib.net/api/get?artist_name=The+Weeknd&track_name=Blinding+Lights')
    .then((r) => r.json())
    .catch((e) => ({ err: (e as Error).message }));
  console.log(
    '  LRCLIB:',
    lrc?.id
      ? { id: lrc.id, trackName: lrc.trackName, hasSynced: Boolean(lrc.syncedLyrics), len: lrc.syncedLyrics?.length }
      : lrc,
  );
}

main().finally(() => p.$disconnect());
