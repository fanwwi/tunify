import { PrismaClient } from '@prisma/client';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const API_BASE = 'http://localhost:4000/api';

async function waitForHealth(maxMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < maxMs) {
    try {
      const res = await fetch(`${API_BASE}/health`);
      if (res.ok) return await res.json();
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('TUNIFY 5.0 API failed to become healthy within timeout');
}

async function main() {
  const prisma = new PrismaClient();
  const report: Record<string, unknown> = {};

  // 1. Database audit — confirm old catalog & rooms tables are gone and user data preserved
  const tables = await prisma.$queryRaw<Array<{ tablename: string }>>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;
  `;
  const tableNames = tables.map((t) => t.tablename);

  const forbiddenTables = [
    'tracks',
    'albums',
    'artists',
    'genres',
    'track_genres',
    'ingestion_jobs',
    'music_sources',
    'listening_rooms',
    'room_participants',
    'room_queue',
    'artist_releases',
  ];
  const remainingForbidden = forbiddenTables.filter((t) => tableNames.includes(t));
  if (remainingForbidden.length > 0) {
    throw new Error(`Forbidden legacy tables still exist: ${remainingForbidden.join(', ')}`);
  }

  const [usersCount, playlistsCount, prefsCount, audioAssetsCount] = await Promise.all([
    prisma.user.count(),
    prisma.playlist.count(),
    prisma.userPreference.count(),
    prisma.storageAsset.count({
      where: {
        OR: [{ key: { startsWith: 'audio/' } }, { mimeType: { startsWith: 'audio/' } }],
      },
    }),
  ]);

  const audioDirExists = fs.existsSync(path.resolve(__dirname, '../uploads/audio'));
  if (audioDirExists || audioAssetsCount > 0) {
    throw new Error('Legacy audio files or audio storage assets still exist!');
  }

  report.database = {
    preservedUsers: usersCount,
    preservedPlaylists: playlistsCount,
    preservedPreferences: prefsCount,
    legacyTablesRemaining: remainingForbidden.length,
    legacyAudioFilesPresent: audioDirExists,
    legacyAudioAssets: audioAssetsCount,
    activeTables: tableNames.length,
  };

  // 2. Start compiled TUNIFY 5.0 API temporarily to verify every live endpoint
  const apiProc = spawn(process.execPath, [path.resolve(__dirname, '../dist/main.js')], {
    cwd: path.resolve(__dirname, '..'),
    stdio: 'pipe',
  });

  try {
    const health = await waitForHealth();
    report.health = health;

    // 3. Verify removed legacy routes return 404
    const [roomsRes, streamRes, catalogRes] = await Promise.all([
      fetch(`${API_BASE}/rooms`),
      fetch(`${API_BASE}/storage/stream/audio/sonora-nocturne-prelude.wav`),
      fetch(`${API_BASE}/catalog/tracks`),
    ]);
    report.removedRoutes = {
      roomsStatus: roomsRes.status,
      audioStreamStatus: streamRes.status,
      oldCatalogStatus: catalogRes.status,
    };

    // 4. Verify Discovery Categories & Popular & Smart Shuffle Modes & Search Suggestions
    const [catRes, modesRes, popRes, searchRes, suggRes, ytStatusRes] = await Promise.all([
      fetch(`${API_BASE}/discovery/categories`).then((r) => r.json()),
      fetch(`${API_BASE}/smart-shuffle/modes`).then((r) => r.json()),
      fetch(`${API_BASE}/discovery/popular?chart=kyrgyzstan`).then((r) => r.json()),
      fetch(`${API_BASE}/search?q=Mirbek+Atabekov&region=KG&language=ky`).then((r) => r.json()),
      fetch(`${API_BASE}/search/suggestions?q=kyrgyz`).then((r) => r.json()),
      fetch(`${API_BASE}/youtube/status`).then((r) => r.json()),
    ]);

    const totalCategories = (catRes.groups || []).reduce(
      (sum: number, g: { categories: unknown[] }) => sum + g.categories.length,
      0,
    );

    report.discovery = {
      groupCount: catRes.groups?.length || 0,
      totalCategories,
      smartShuffleModesCount: modesRes.modes?.length || 0,
      popularKyrgyzSource: popRes.sourceType,
      popularUpdatedAt: popRes.updatedAt,
      searchSuggestionsCount: suggRes.suggestions?.length || 0,
      searchApiConfigured: searchRes.apiConfigured,
      searchLiveResultCount: searchRes.songs?.length || 0,
      youtubeQuotaStatus: ytStatusRes,
    };

    // 5. Register temporary verification user -> Auth + Favorites + Playlists + Recently Played + Taste Profile + Smart Shuffle + Lyrics
    const tempEmail = `verify-${Date.now()}@tunify.local`;
    const tempUsername = `verify_${Date.now().toString().slice(-8)}`;
    const regRes = await fetch(`${API_BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: tempEmail,
        username: tempUsername,
        displayName: 'TUNIFY Verifier',
        password: 'VerifyPassword123!',
      }),
    });
    if (!regRes.ok) {
      throw new Error(`Temp registration failed with status ${regRes.status}`);
    }
    const loginJson = (await regRes.json()) as { accessToken: string; user: { id: string } };
    // Elevate temp user temporarily to ADMIN in DB to verify immediate authorized lyrics publishing
    await prisma.user.update({ where: { id: loginJson.user.id }, data: { role: 'ADMIN' } });
    // Re-login to get ADMIN JWT claim
    const loginRes = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: tempEmail, password: 'VerifyPassword123!' }),
    });
    const adminLogin = (await loginRes.json()) as { accessToken: string; user: { id: string } };
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminLogin.accessToken}`,
    };

    const testVideoId = 'dQw4w9WgXcQ';

    // Favorite Song toggle
    const favOn = await fetch(`${API_BASE}/library/liked/${testVideoId}`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        title: 'Verification Test Song',
        artist: 'Mirbek Atabekov',
        genre: 'Kyrgyz Pop',
        countryCode: 'KG',
        language: 'ky',
        durationSec: 210,
      }),
    }).then((r) => r.json());

    // Playlist create + add YouTube video item
    const createdPl = await fetch(`${API_BASE}/playlists`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ title: 'TUNIFY 5 Verification Playlist', isPublic: true }),
    }).then((r) => r.json());
    const addedPlItem = await fetch(`${API_BASE}/playlists/${createdPl.id}/items`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        videoId: testVideoId,
        title: 'Verification Test Song',
        artist: 'Mirbek Atabekov',
        genre: 'Kyrgyz Pop',
        countryCode: 'KG',
        language: 'ky',
        durationSec: 210,
      }),
    }).then((r) => r.json());

    // Playback Event -> Recently Played -> Taste Profile
    await fetch(`${API_BASE}/playback/event`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        videoId: testVideoId,
        eventType: 'PLAY',
        title: 'Verification Test Song',
        artist: 'Mirbek Atabekov',
        genre: 'Kyrgyz Pop',
        countryCode: 'KG',
        language: 'ky',
        durationSec: 210,
        contextType: 'verification',
      }),
    });

    const recentJson = await fetch(`${API_BASE}/playback/recent`, { headers: authHeaders }).then(
      (r) => r.json(),
    );
    const tasteJson = await fetch(`${API_BASE}/taste/profile`, { headers: authHeaders }).then(
      (r) => r.json(),
    );
    const shuffleJson = await fetch(
      `${API_BASE}/smart-shuffle/generate?mode=my_taste&limit=10`,
      { headers: authHeaders },
    ).then((r) => r.json());

    // Authorized Lyrics test (Kyrgyz LRC)
    await fetch(`${API_BASE}/lyrics/video/${testVideoId}`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        language: 'ky',
        titleHint: 'Verification Test Song',
        artistHint: 'Mirbek Atabekov',
        content: '[00:01.00] Салам Кыргызстан\n[00:05.50] TUNIFY 5.0 синхрондуу текст',
        licenseNote: 'Verification test authorized sample',
      }),
    });
    const lyricsJson = await fetch(`${API_BASE}/lyrics/video/${testVideoId}`).then((r) => r.json());
    const missingLyricsJson = await fetch(`${API_BASE}/lyrics/video/nonexistent99`).then((r) =>
      r.json(),
    );

    report.userFlows = {
      favoriteSaved: favOn.liked === true,
      playlistCreatedAndItemAdded: Boolean(createdPl?.id && addedPlItem?.videoId === testVideoId),
      recentlyPlayedCount: recentJson.uniqueSongs?.length || 0,
      tasteTopGenres: tasteJson.topGenres?.map((g: { name: string }) => g.name) || [],
      tasteTopCountries: tasteJson.favoriteCountries?.map((c: { code: string }) => c.code) || [],
      smartShuffleTasteSignals: shuffleJson.tasteSignalsUsed,
      lyricsAvailableForSeeded: lyricsJson.available === true && lyricsJson.lyrics?.[0]?.lines?.length === 2,
      lyricsUnavailableStateClean: missingLyricsJson.available === false,
    };

    // Cleanup synthetic verification user & entries (preserving all original users/playlists untouched)
    await prisma.videoLyrics.deleteMany({ where: { videoId: testVideoId } });
    await prisma.user.delete({ where: { id: loginJson.user.id } });

    console.log('\n=== TUNIFY 5.0 VERIFICATION REPORT ===');
    console.log(JSON.stringify(report, null, 2));
  } finally {
    apiProc.kill();
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('[VERIFY] Failed:', err);
  process.exit(1);
});
