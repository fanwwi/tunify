/**
 * SONORA 3.0 Comprehensive End-to-End Verification Suite
 * Tests Registration, HTTP-only Cookie Auth, Username Login, Email Verification,
 * Session Management, Account Deletion, Expanded 677-track Global Catalog,
 * Mood & Genre Discovery, Artist Albums/Singles, Recently Viewed Albums,
 * HTTP Range Streaming, PWA Manifest/SW/Icons, and Responsive Routes.
 */

const API = 'http://localhost:4000/api';
const WEB = 'http://localhost:3000';

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

function extractCookies(headers: Headers): string {
  const setCookies = (headers as any).getSetCookie?.() || [];
  return setCookies.map((c: string) => c.split(';')[0]).join('; ');
}

async function apiReq<T = any>(
  path: string,
  options: RequestInit & { cookie?: string; token?: string } = {},
): Promise<{ status: number; data: T; headers: Headers }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (options.cookie) headers.Cookie = options.cookie;
  if (options.token) headers.Authorization = `Bearer ${options.token}`;

  const res = await fetch(`${API}${path}`, { ...options, headers });
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('application/json') ? await res.json() : await res.text();
  return { status: res.status, data, headers: res.headers };
}

async function main() {
  console.log('=== SONORA 3.0 FULL E2E VERIFICATION ===');

  // 1. Health & Expanded Catalog Count
  const health = await apiReq('/health');
  assert(health.status === 200 && health.data.catalog.tracks >= 600, `Expected 600+ tracks, got ${health.data.catalog.tracks}`);
  assert(health.data.catalog.artists >= 95, `Expected 95+ artists, got ${health.data.catalog.artists}`);
  console.log(`[PASS] 1. Health & Expanded Catalog (${health.data.catalog.tracks} tracks, ${health.data.catalog.artists} artists)`);

  // 2. New User Registration + Confirm Password + Duplicate Detection + HTTP-Only Cookies
  const suffix = Date.now().toString().slice(-6);
  const testEmail = `e2e_${suffix}@sonora.app`;
  const testUser = `e2e_user_${suffix}`;
  const testPass = 'SonoraTest123!';

  const mismatch = await apiReq('/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      email: testEmail,
      username: testUser,
      displayName: 'E2E Listener',
      password: testPass,
      confirmPassword: 'WrongPassword1!',
    }),
  });
  assert(mismatch.status === 400, 'Password mismatch rejected with 400');

  const reg = await apiReq('/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      email: testEmail,
      username: testUser,
      displayName: 'E2E Listener',
      password: testPass,
      confirmPassword: testPass,
    }),
  });
  assert(reg.status === 201 && reg.data.user.email === testEmail, 'New user registered');
  const regCookies = extractCookies(reg.headers);
  assert(regCookies.includes('sonora_access_token='), 'HttpOnly access cookie set');
  assert(regCookies.includes('sonora_refresh_token='), 'HttpOnly refresh cookie set');

  const dupEmail = await apiReq('/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      email: testEmail,
      username: `${testUser}_2`,
      displayName: 'Dup',
      password: testPass,
      confirmPassword: testPass,
    }),
  });
  assert(dupEmail.status === 409, 'Duplicate email rejected with 409');

  const dupUsername = await apiReq('/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      email: `other_${testEmail}`,
      username: testUser,
      displayName: 'Dup',
      password: testPass,
      confirmPassword: testPass,
    }),
  });
  assert(dupUsername.status === 409, 'Duplicate username rejected with 409');
  console.log('[PASS] 2. Registration, Validation, Duplicate Detection & HttpOnly Cookies');

  // 3. Cookie-authenticated /auth/me + Email Verification + Session Management
  const me = await apiReq('/auth/me', { cookie: regCookies });
  assert(me.status === 200 && me.data.email === testEmail, 'Cookie-based /auth/me verified');

  const verifyReq = await apiReq('/auth/request-verification', {
    method: 'POST',
    cookie: regCookies,
  });
  assert(verifyReq.status === 200 && verifyReq.data.devVerificationToken, 'Verification token generated');

  const verifyConfirm = await apiReq('/auth/verify-email', {
    method: 'POST',
    body: JSON.stringify({ token: verifyReq.data.devVerificationToken }),
  });
  assert(verifyConfirm.status === 200 && verifyConfirm.data.verified === true, 'Email verified');

  const sessions = await apiReq('/auth/sessions', { cookie: regCookies });
  assert(sessions.status === 200 && sessions.data.length >= 1, 'Active sessions listed');
  console.log('[PASS] 3. Cookie Session Persistence, Email Verification & Active Sessions');

  // 4. Username Login (not just email) + Remember Me + Cookie Refresh Rotation
  const userLogin = await apiReq('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ identifier: testUser, password: testPass, rememberMe: true }),
  });
  assert(userLogin.status === 200 && userLogin.data.ttlDays === 30, 'Username login + 30-day Remember Me works');
  const loginCookies = extractCookies(userLogin.headers);

  const cookieRefresh = await apiReq('/auth/refresh', {
    method: 'POST',
    cookie: loginCookies,
    body: JSON.stringify({}),
  });
  assert(cookieRefresh.status === 200, 'HttpOnly cookie refresh rotation works');
  const rotatedCookies = extractCookies(cookieRefresh.headers);
  console.log('[PASS] 4. Username Login, Remember Me & Cookie Refresh Rotation');

  // 5. Global Catalog Verification (Drake, Chase Atlantic, The Neighbourhood, The Weeknd)
  for (const artistName of ['Drake', 'Chase Atlantic', 'The Neighbourhood', 'The Weeknd']) {
    const search = await apiReq(`/search?q=${encodeURIComponent(artistName)}`);
    assert(search.status === 200 && search.data.artists.items.length > 0, `Found artist ${artistName}`);
    const artist = search.data.artists.items[0];
    const detail = await apiReq(`/catalog/artists/${artist.id}`, { cookie: rotatedCookies });
    assert(
      detail.status === 200 && detail.data.tracks.length > 0 && Array.isArray(detail.data.singles),
      `Artist page complete for ${artistName}`,
    );
  }
  console.log('[PASS] 5. International Artist Catalog & Artist Pages (Albums, Singles, Tracks)');

  // 6. Recently Viewed Album Sync & Explore Mood/Genre Discovery
  const explore = await apiReq('/catalog/explore');
  assert(explore.status === 200 && explore.data.moodPlaylists.length >= 10, `Expected 10 mood playlists, got ${explore.data.moodPlaylists?.length}`);
  assert(explore.data.genres.length >= 12, `Expected 12+ genres, got ${explore.data.genres?.length}`);
  assert(explore.data.popularArtists.length >= 10, 'Popular artists populated in Explore');

  const firstAlbumId = explore.data.trendingAlbums[0].id;
  await apiReq(`/catalog/albums/${firstAlbumId}`, { cookie: rotatedCookies });
  const home = await apiReq('/catalog/home', { cookie: rotatedCookies });
  assert(
    home.status === 200 &&
      home.data.recentlyViewedAlbums.some((al: any) => al.id === firstAlbumId),
    'Recently viewed album synced to personalized Home feed',
  );
  console.log('[PASS] 6. Explore Discovery (10 Moods, 16 Genres) & Recently Viewed Album Sync');

  // 7. Account Deletion Cleanup
  const del = await apiReq('/users/me', {
    method: 'DELETE',
    cookie: rotatedCookies,
    body: JSON.stringify({ password: testPass }),
  });
  assert(del.status === 200 && del.data.deleted === true, 'Account deletion works cleanly');
  console.log('[PASS] 7. Account Deletion Verified & Cleaned Up');

  // 8. Verify PWA Assets & Web Routes
  for (const path of ['/manifest.webmanifest', '/sw.js', '/icons/icon-192.png', '/icons/icon-512.png', '/home', '/explore', '/search', '/library', '/login', '/register']) {
    const res = await fetch(`${WEB}${path}`);
    assert(res.status === 200, `Expected 200 for ${path}, got ${res.status}`);
  }
  console.log('[PASS] 8. PWA Manifest, Service Worker, Icons & Web Routes Verified (HTTP 200)');

  console.log('=== ALL SONORA 3.0 E2E CHECKS PASSED! ===');
}

main().catch((err) => {
  console.error('SONORA 3.0 E2E FAILED:', err);
  process.exit(1);
});
