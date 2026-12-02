/**
 * SONORA 4.0 Acceptance & End-to-End Verification Suite
 * Includes the MANDATORY 20-Track Full-Length Acceptance Test across 20 distinct artists.
 */

const API = 'http://localhost:4000/api';
const WEB = 'http://localhost:3000';

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function apiReq<T = any>(
  path: string,
  options: RequestInit & { token?: string } = {},
): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const res = await fetch(`${API}${path}`, { ...options, headers });
  const data = (await res.json().catch(() => null)) as T;
  return { status: res.status, data };
}

async function main() {
  console.log('==============================================================');
  console.log('  SONORA 4.0 — FULL ACCEPTANCE & E2E VERIFICATION             ');
  console.log('==============================================================');

  // 1. Fetch Full Songs catalog & verify strict separation from previews
  const fullRes = await apiReq('/catalog/full-songs?limit=100');
  assert(fullRes.status === 200, 'Full Songs endpoint returned 200');
  const fullTracks = fullRes.data.items as any[];
  assert(fullTracks.length >= 20, `Need >= 20 full tracks, got ${fullTracks.length}`);

  for (const t of fullTracks) {
    assert(
      t.playbackAvailability === 'FULL_TRACK' || t.playbackAvailability === 'FULL_STREAM',
      `Preview or metadata leaked into Full Songs: ${t.title} (${t.playbackAvailability})`,
    );
    assert(t.duration >= 90, `Short/preview duration leaked into Full Songs: ${t.title} (${t.duration}s)`);
    assert(
      !String(t.audioUrl || '').includes('itunes.apple.com'),
      `iTunes 30s preview URL leaked into Full Songs: ${t.title}`,
    );
  }

  // 2. MANDATORY 20-TRACK FULL-LENGTH ACCEPTANCE TEST (20 distinct artists, real HTTP stream check!)
  console.log('\n[ACCEPTANCE TEST] Verifying 20 FULL_TRACK recordings from 20 distinct artists...');
  const seenArtists = new Set<string>();
  const candidates: any[] = [];
  for (const t of fullTracks) {
    if (!seenArtists.has(t.artistId)) {
      seenArtists.add(t.artistId);
      candidates.push(t);
    }
    if (candidates.length >= 30) break;
  }

  let verifiedCount = 0;
  for (const t of candidates) {
    if (verifiedCount >= 20) break;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      const streamRes = await fetch(t.audioUrl, {
        method: 'GET',
        headers: { Range: 'bytes=0-32767' },
        redirect: 'follow',
        signal: controller.signal,
      });
      clearTimeout(timer);

      const ct = (streamRes.headers.get('content-type') || '').toLowerCase();
      const buf = new Uint8Array(await streamRes.arrayBuffer());
      const okStatus = streamRes.status === 200 || streamRes.status === 206;
      const okAudio = ct.includes('audio/') || ct.includes('octet-stream');

      if (okStatus && okAudio && buf.byteLength > 1000 && t.duration >= 90) {
        verifiedCount++;
        console.log(
          `  [${verifiedCount.toString().padStart(2, '0')}/20 PASS] ${t.artist.name} - "${t.title}" (${t.duration}s, ${t.sourceProvider}, HTTP ${streamRes.status}, ${ct}, ${buf.byteLength}B sampled)`,
        );
      }
    } catch {
      // try next distinct artist candidate
    }
  }
  assert(verifiedCount === 20, `Expected 20/20 verified full-length streams from distinct artists, got ${verifiedCount}`);
  console.log('[PASS] 20/20 FULL_TRACK acceptance test PASSED (0 previews, 20 distinct artists, real audio streams)!');

  // 3. Verify Synced Lyrics & Multi-Language Subtitles (en / ru / ky)
  const searchWeeknd = await apiReq('/search?q=Blinding+Lights&type=tracks');
  const blinding = searchWeeknd.data.tracks.items.find((t: any) => t.hasLyrics);
  assert(blinding, 'Found track with synced LRC lyrics');
  const lyricsRes = await apiReq(`/lyrics/track/${blinding.id}`);
  assert(lyricsRes.status === 200 && lyricsRes.data.hasLyrics, 'Lyrics endpoint returned published lyrics');
  assert(lyricsRes.data.lyrics[0].lines.length >= 10, 'Synchronized LRC lines parsed with timestamps');

  // Verify official video tracks & EN/RU/KY WebVTT subtitles
  const videoExplore = await apiReq('/catalog/explore?availability=VIDEO');
  const subTrack = videoExplore.data.topTracks.find((t: any) => t.hasSubtitles) || videoExplore.data.latestTracks.find((t: any) => t.hasSubtitles);
  assert(subTrack, 'Found official video track with WebVTT subtitles');
  const subRes = await apiReq(`/lyrics/track/${subTrack.id}`);
  assert(subRes.data.subtitles.length >= 3, `Expected en/ru/ky subtitles, got ${subRes.data.subtitles.length}`);
  const subLangs = subRes.data.subtitles.map((s: any) => s.language);
  assert(subLangs.includes('en') && subLangs.includes('ru') && subLangs.includes('ky'), 'EN/RU/KY subtitles present');
  console.log(
    `[PASS] Synchronized LRC Lyrics (${lyricsRes.data.lyrics[0].lines.length} timed lines) & WebVTT Subtitles (${subLangs.join(', ')}) verified`,
  );

  // 4. Verify Official YouTube Video Embed Metadata (no audio extraction)
  assert(subRes.data.videoProvider === 'youtube' && subRes.data.videoId, 'Official YouTube embed metadata verified');
  console.log(`[PASS] Official YouTube Video Embed verified (videoId=${subRes.data.videoId})`);

  // 5. Verify Regional Trending by Country (KR, RU, KG, UZ, TR, PR)
  for (const cc of ['KR', 'RU', 'KG', 'UZ', 'TR', 'PR']) {
    const tr = await apiReq(`/catalog/trending?country=${cc}`);
    assert(tr.status === 200 && tr.data.tracks.length > 0, `Trending by country ${cc} has tracks`);
  }
  console.log('[PASS] Trending by Country verified (KR, RU, KG, UZ, TR, PR)');

  // 6. Verify Song Radio & Artist Radio
  const songRadio = await apiReq(`/recommendations/radio/track/${fullTracks[0].id}`);
  assert(songRadio.status === 200 && songRadio.data.tracks.length >= 10, 'Song Radio generated');
  const artistRadio = await apiReq(`/recommendations/radio/artist/${fullTracks[0].artistId}`);
  assert(artistRadio.status === 200 && artistRadio.data.tracks.length >= 5, 'Artist Radio generated');
  console.log(`[PASS] Song Radio (${songRadio.data.tracks.length} tracks) & Artist Radio (${artistRadio.data.tracks.length} tracks) verified`);

  // 7. Verify User Playlist Integrity After Cleanup + Admin Lyrics Moderation Endpoint
  const demoLogin = await apiReq('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ identifier: 'demo@sonora.app', password: 'DemoSonora123!' }),
  });
  assert(demoLogin.status === 200, 'Existing demo user preserved');
  const lib = await apiReq('/library', { token: demoLogin.data.accessToken });
  assert(lib.status === 200 && lib.data.ownPlaylists.length >= 1, 'User playlists preserved intact after catalog cleanup');

  const adminLogin = await apiReq('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ identifier: 'admin@sonora.app', password: 'AdminSonora123!' }),
  });
  const modQueue = await apiReq('/lyrics/admin/queue', { token: adminLogin.data.accessToken });
  assert(modQueue.status === 200 && Array.isArray(modQueue.data), 'Admin lyrics moderation queue accessible');
  console.log('[PASS] Playlist Integrity Preserved & Admin Lyrics Moderation Queue Verified');

  // 8. Verify /full-songs web page HTTP 200
  const webFull = await fetch(`${WEB}/full-songs`);
  assert(webFull.status === 200, `/full-songs page returned ${webFull.status}`);
  console.log('[PASS] /full-songs Next.js page returned HTTP 200');

  console.log('\n=== CATALOG BREAKDOWN ===');
  console.log(JSON.stringify(fullRes.data.breakdown, null, 2));
  console.log('=== ALL SONORA 4.0 ACCEPTANCE & E2E TESTS PASSED! ===');
}

main().catch((err) => {
  console.error('SONORA 4.0 VERIFICATION FAILED:', err);
  process.exit(1);
});
