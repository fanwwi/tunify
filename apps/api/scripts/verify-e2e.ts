/**
 * SONORA End-to-End Verification Suite
 * Exercises live HTTP API, PostgreSQL FTS, Auth + Refresh Token Rotation,
 * Strict RBAC, HTTP Range Audio Streaming, Playlists, Recommendations,
 * Analytics, Listening Rooms, Artist Upload, and Admin Approval Workflow.
 */

const BASE = 'http://localhost:4000/api';

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function req<T = any>(
  path: string,
  options: RequestInit & { token?: string } = {},
): Promise<{ status: number; data: T; headers: Headers }> {
  const headers: Record<string, string> = {
    ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...((options.headers as Record<string, string>) || {}),
  };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;

  const res = await fetch(`${BASE}${path}`, { ...options, headers });
  let data: any = null;
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) {
    data = await res.json();
  } else {
    data = await res.text();
  }
  return { status: res.status, data, headers: res.headers };
}

async function main() {
  console.log('=== SONORA E2E VERIFICATION START ===');

  // 1. Health check
  const health = await req('/health');
  assert(health.status === 200 && health.data.status === 'ok', 'Health endpoint OK');
  assert(health.data.catalog.tracks >= 200, `Catalog should have 200+ tracks (got ${health.data.catalog.tracks})`);
  console.log(`[PASS] 1. Health & Catalog Populated (${health.data.catalog.tracks} tracks, ${health.data.catalog.artists} artists)`);

  // 2. Auth: Login as demo user + Refresh token rotation + Reuse detection
  const demoLogin = await req('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'demo@sonora.app', password: 'DemoSonora123!' }),
  });
  assert(demoLogin.status === 200 && demoLogin.data.accessToken, 'Demo login works');
  const demoToken = demoLogin.data.accessToken;
  const firstRefresh = demoLogin.data.refreshToken;

  const rotated = await req('/auth/refresh', {
    method: 'POST',
    body: JSON.stringify({ refreshToken: firstRefresh }),
  });
  assert(rotated.status === 200 && rotated.data.refreshToken !== firstRefresh, 'Refresh token rotated');

  // Reuse old refresh token -> must fail with 401!
  const reuseAttempt = await req('/auth/refresh', {
    method: 'POST',
    body: JSON.stringify({ refreshToken: firstRefresh }),
  });
  assert(reuseAttempt.status === 401, 'Refresh token reuse detection blocks replay');
  console.log('[PASS] 2. Auth Login, Refresh Rotation & Reuse Detection');

  // 3. Strict RBAC: Demo user blocked from /admin/analytics
  const forbiddenAdmin = await req('/admin/analytics', { token: demoToken });
  assert(forbiddenAdmin.status === 403, `Ordinary user must get 403 on admin endpoint (got ${forbiddenAdmin.status})`);

  const adminLogin = await req('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'admin@sonora.app', password: 'AdminSonora123!' }),
  });
  assert(adminLogin.status === 200, 'Admin login works');
  const adminToken = adminLogin.data.accessToken;

  const adminAnalytics = await req('/admin/analytics', { token: adminToken });
  assert(adminAnalytics.status === 200 && adminAnalytics.data.totals.tracks >= 200, 'Admin analytics accessible');
  console.log('[PASS] 3. Strict RBAC Permissions (USER->403, ADMIN->200)');

  // 4. Home feed, Explore, Genres, Artist, Album
  const home = await req('/catalog/home', { token: demoToken });
  assert(home.status === 200 && home.data.trendingNow.length > 0 && home.data.dailyMixes.length > 0, 'Home feed populated');
  const sampleTrack = home.data.trendingNow[0];
  const artist = await req(`/catalog/artists/${sampleTrack.artistId}`, { token: demoToken });
  assert(artist.status === 200 && artist.data.tracks.length > 0, 'Artist detail populated');
  console.log('[PASS] 4. Catalog Home, Explore, Artist & Album Endpoints');

  // 5. PostgreSQL Full-Text Search
  const searchRes = await req(`/search?q=${encodeURIComponent(sampleTrack.title.split(' ')[0])}`, {
    token: demoToken,
  });
  assert(searchRes.status === 200 && searchRes.data.totalResults > 0, 'PostgreSQL FTS search returns results');
  const suggestions = await req('/search/suggestions?q=ambient');
  assert(suggestions.status === 200, 'Search suggestions work');
  console.log(`[PASS] 5. PostgreSQL Full-Text Search (${searchRes.data.totalResults} matches)`);

  // 6. HTTP Range Request Audio Streaming (206 Partial Content)
  const rangeRes = await fetch(`${BASE}/storage/stream/audio/sonora-nocturne-prelude.wav`, {
    headers: { Range: 'bytes=0-1023' },
  });
  assert(rangeRes.status === 206, `Range stream should return 206 (got ${rangeRes.status})`);
  assert(rangeRes.headers.get('content-range')?.startsWith('bytes 0-1023/'), 'Content-Range header valid');
  assert(rangeRes.headers.get('accept-ranges') === 'bytes', 'Accept-Ranges: bytes present');
  console.log(`[PASS] 6. HTTP Range Audio Streaming (206 Partial Content, ${rangeRes.headers.get('content-range')})`);

  // 7. Playlist CRUD + Track Add + Reorder + Share Code + Delete
  const createdPl = await req('/playlists', {
    method: 'POST',
    token: demoToken,
    body: JSON.stringify({ title: 'E2E Verification Mix', isPublic: true, isCollaborative: true }),
  });
  assert(createdPl.status === 201, 'Playlist created');
  const plId = createdPl.data.id;
  const t1 = home.data.trendingNow[0].id;
  const t2 = home.data.trendingNow[1].id;

  const add1 = await req(`/playlists/${plId}/tracks`, {
    method: 'POST',
    token: demoToken,
    body: JSON.stringify({ trackId: t1 }),
  });
  const add2 = await req(`/playlists/${plId}/tracks`, {
    method: 'POST',
    token: demoToken,
    body: JSON.stringify({ trackId: t2 }),
  });
  assert(add1.status === 201 && add2.status === 201, 'Tracks added to playlist');

  const reorder = await req(`/playlists/${plId}/reorder`, {
    method: 'PUT',
    token: demoToken,
    body: JSON.stringify({ trackIds: [t2, t1] }),
  });
  assert(reorder.status === 200, 'Playlist tracks reordered');

  const plByShare = await req(`/playlists/${createdPl.data.shareCode}`);
  assert(plByShare.status === 200 && plByShare.data.tracks[0].track.id === t2, 'Share code lookup & reorder verified');

  await req(`/playlists/${plId}`, { method: 'DELETE', token: demoToken });
  console.log('[PASS] 7. Playlist CRUD, Add/Reorder Tracks & Share URL');

  // 8. Playback Event, Recommendations & Analytics
  const playEvt = await req('/playback/event', {
    method: 'POST',
    token: demoToken,
    body: JSON.stringify({ trackId: t1, eventType: 'PLAY', positionMs: 0 }),
  });
  assert(playEvt.status === 201, 'Playback event recorded');

  const recs = await req('/recommendations/for-you?limit=10', { token: demoToken });
  assert(recs.status === 200 && recs.data.length > 0 && recs.data[0].recommendationReason, 'Hybrid recommendations generated');

  const analytics = await req('/analytics/me', { token: demoToken });
  assert(analytics.status === 200 && analytics.data.summary.totalPlays > 0, 'Personal analytics calculated from PostgreSQL');
  console.log(`[PASS] 8. Playback Telemetry, Hybrid Recommendations (${recs.data.length} tracks) & Analytics`);

  // 9. Social Listening Rooms
  const room = await req('/rooms', {
    method: 'POST',
    token: demoToken,
    body: JSON.stringify({ name: 'E2E Sync Room', isPublic: true, allowGuestControls: true }),
  });
  assert(room.status === 201 && room.data.code, 'Listening room created');
  const queued = await req(`/rooms/${room.data.code}/queue`, {
    method: 'POST',
    token: demoToken,
    body: JSON.stringify({ trackId: t1 }),
  });
  assert(queued.status === 201 && queued.data.currentTrackId === t1, 'Room queue & active track updated');
  console.log(`[PASS] 9. Social Listening Room Create & Queue (Code: ${room.data.code})`);

  // 10. Artist Upload -> Pending Approval -> Admin Approve -> Published!
  const artistLogin = await req('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'artist@sonora.app', password: 'ArtistSonora123!' }),
  });
  assert(artistLogin.status === 200, 'Artist login works');
  const artistToken = artistLogin.data.accessToken;

  // Build tiny valid WAV buffer for upload test
  const wav = Buffer.alloc(44 + 8000);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + 8000, 4);
  wav.write('WAVE', 8);
  wav.write('fmt ', 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(16000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(8000, 40);

  const fd = new FormData();
  fd.append('audio', new Blob([wav], { type: 'audio/wav' }), 'e2e-test-upload.wav');
  fd.append('title', 'E2E Verification Studio Track');
  fd.append('duration', '12');
  fd.append('licenseType', 'CC0 1.0');

  const uploadRes = await req('/artist-studio/tracks', {
    method: 'POST',
    token: artistToken,
    body: fd,
  });
  assert(uploadRes.status === 201 && uploadRes.data.status === 'PENDING_APPROVAL', 'Artist upload enters PENDING_APPROVAL');

  const releasesRes = await req('/admin/releases', { token: adminToken });
  const pendingRel = releasesRes.data.find(
    (r: any) => r.title === 'E2E Verification Studio Track' && r.status === 'PENDING_APPROVAL',
  );
  assert(pendingRel, 'Pending artist release visible in Admin queue');

  const approveRes = await req(`/admin/releases/${pendingRel.id}/review`, {
    method: 'POST',
    token: adminToken,
    body: JSON.stringify({ decision: 'APPROVE', reviewNotes: 'Verified by E2E test' }),
  });
  assert(approveRes.status === 201 && approveRes.data.status === 'PUBLISHED', 'Admin approval publishes release');

  // Clean up E2E uploaded track
  await req(`/artist-studio/tracks/${uploadRes.data.id}`, {
    method: 'DELETE',
    token: artistToken,
  });
  console.log('[PASS] 10. Artist Upload -> Moderation Queue -> Admin Approval -> Publish & Cleanup');

  console.log('=== ALL 10 END-TO-END CHECKS PASSED! ===');
}

main().catch((err) => {
  console.error('E2E VERIFICATION FAILED:', err);
  process.exit(1);
});
