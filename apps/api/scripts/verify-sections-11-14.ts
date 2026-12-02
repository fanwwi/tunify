import 'reflect-metadata';
import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import { Role } from '@prisma/client';
import { AppModule } from '../dist/app.module';
import { AllExceptionsFilter } from '../dist/common/filters/all-exceptions.filter';
import { PrismaService } from '../dist/prisma/prisma.service';
import { AdminService } from '../dist/modules/admin/admin.service';
import { UsersService } from '../dist/modules/users/users.service';
import { SearchService } from '../dist/modules/search/search.service';
import { YouTubeService } from '../dist/modules/youtube/youtube.service';
import {
  normalizeError,
  isTechnicalErrorString,
  type AppLocale,
} from '../../web/src/lib/error-handler';
import { getDefaultRouteForRole, resolvePostLoginRoute } from '../../web/src/lib/auth-routing';

function extractCookies(headers: Headers): Record<string, { value: string; raw: string }> {
  const getSetCookie = (headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
  const rawList = typeof getSetCookie === 'function' ? getSetCookie.call(headers) : [];
  const map: Record<string, { value: string; raw: string }> = {};
  for (const raw of rawList) {
    const first = raw.split(';')[0] || '';
    const eq = first.indexOf('=');
    if (eq > 0) {
      map[first.slice(0, eq).trim()] = { value: first.slice(eq + 1).trim(), raw };
    }
  }
  return map;
}

async function main() {
  const app = await NestFactory.create(AppModule, { logger: false });
  app.setGlobalPrefix('api');
  app.use(cookieParser());
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useGlobalFilters(new AllExceptionsFilter());

  await app.listen(0);
  const url = await app.getUrl();
  const baseUrl = `${url}/api`;

  const prisma = app.get(PrismaService);
  const adminService = app.get(AdminService);
  const usersService = app.get(UsersService);
  const searchService = app.get(SearchService);
  const youtubeService = app.get(YouTubeService);

  const testEmail = `verify_s11_14_${Date.now()}@tunify.test`;
  const testUsername = `verify_${Date.now().toString().slice(-8)}`;
  let testUserId: string | null = null;

  try {
    // 1. Audit existing users & single admin in DB
    const existingUsers = await prisma.user.findMany({
      select: { id: true, email: true, role: true, isActive: true },
      orderBy: { createdAt: 'asc' },
    });
    const admins = existingUsers.filter((u) => u.role === Role.ADMIN);
    assert.strictEqual(admins.length, 1, `Expected exactly 1 ADMIN account, found ${admins.length}`);
    console.log(`[PASS] Single Admin Verified: ${admins[0].email} (total existing users: ${existingUsers.length})`);

    // 2. Section 11: Manual Search — verify frontend has zero auto-debounce & repeat search hits cache
    const searchPageSrc = fs.readFileSync(
      path.resolve(__dirname, '../../web/src/app/search/page.tsx'),
      'utf8',
    );
    assert(!searchPageSrc.includes('debouncedQuery'), 'search/page.tsx must not contain debouncedQuery');
    assert(searchPageSrc.includes('onSubmit={handleFormSubmit}'), 'search/page.tsx must use form submit');
    assert(searchPageSrc.includes('type="submit"'), 'search/page.tsx must have an explicit submit button');

    let outboundSearchCalls = 0;
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const target = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (target.includes('googleapis.com/youtube/v3/search')) {
        outboundSearchCalls += 1;
        return new Response(
          JSON.stringify({
            items: [
              {
                id: { videoId: 'dQw4w9WgXcQ' },
                snippet: {
                  title: 'Test Song Official Video',
                  channelId: 'UCtest123',
                  channelTitle: 'Test Artist',
                  publishedAt: new Date().toISOString(),
                  thumbnails: { high: { url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg' } },
                },
              },
            ],
            pageInfo: { totalResults: 1 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (target.includes('googleapis.com/youtube/v3/videos')) {
        return new Response(
          JSON.stringify({
            items: [
              {
                id: 'dQw4w9WgXcQ',
                snippet: {
                  title: 'Test Song Official Video',
                  channelId: 'UCtest123',
                  channelTitle: 'Test Artist',
                  publishedAt: new Date().toISOString(),
                  thumbnails: { high: { url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg' } },
                },
                contentDetails: { duration: 'PT3M30S' },
                status: { embeddable: true, privacyStatus: 'public' },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return origFetch(input, init);
    }) as typeof fetch;

    try {
      const uniqueQuery = `tunify manual test ${Date.now()}`;
      // Typing without submit -> 0 calls
      assert.strictEqual(outboundSearchCalls, 0);
      // First submit -> 1 YouTube search.list call
      const s1 = await searchService.search({ q: uniqueQuery, type: 'songs' });
      assert.strictEqual(outboundSearchCalls, 1, 'First uncached search should call YouTube search.list once');
      assert.strictEqual(s1.songs.length, 1);
      // Repeat submit with same query (different casing/whitespace) -> 0 new calls (Global Search Cache hit!)
      const s2 = await searchService.search({
        q: `  ${uniqueQuery.toUpperCase()}  `,
        type: 'songs',
      });
      assert.strictEqual(outboundSearchCalls, 1, 'Repeated search must use cache with 0 new YouTube calls');
      assert.strictEqual(s2.cached, true);
    } finally {
      globalThis.fetch = origFetch;
    }
    console.log('[PASS] Section 11: Manual search submit-only + cache hit on repeat (0 extra calls)');

    // 3. Section 12: User-Friendly Error Handler (RU, EN, KY) + Backend AllExceptionsFilter
    const locales: AppLocale[] = ['ru', 'en', 'ky'];
    const scenarios = [
      { err: new TypeError('Failed to fetch'), ctx: 'generic' as const },
      { err: { status: 401, code: 'INVALID_CREDENTIALS', message: 'Invalid credentials' }, ctx: 'auth_login' as const },
      { err: { status: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' }, ctx: 'generic' as const },
      { err: { status: 403, code: 'FORBIDDEN', message: 'Forbidden' }, ctx: 'admin' as const },
      { err: { status: 404, code: 'NOT_FOUND', message: 'Not found' }, ctx: 'search' as const },
      { err: { status: 429, code: 'RATE_LIMITED', message: '429 Too Many Requests' }, ctx: 'generic' as const },
      { err: { status: 429, code: 'QUOTA_EXCEEDED', message: 'YouTube quota exceeded' }, ctx: 'search' as const },
      { err: { status: 500, code: 'INTERNAL_ERROR', message: 'PrismaClientUnknownRequestError ECONNREFUSED' }, ctx: 'music' as const },
      { err: { status: 500, message: 'Internal Server Error' }, ctx: 'recommendations' as const },
    ];
    for (const loc of locales) {
      for (const sc of scenarios) {
        const res = normalizeError(sc.err, sc.ctx, loc);
        assert(res.userMessage.length > 5, `Empty message for ${loc}/${sc.ctx}`);
        assert(
          !isTechnicalErrorString(res.userMessage),
          `Technical leak detected in ${loc}: "${res.userMessage}"`,
        );
      }
    }
    const aborted = normalizeError(Object.assign(new Error('The user aborted a request.'), { name: 'AbortError' }), 'generic', 'ru');
    assert.strictEqual(aborted.isAborted, true);
    assert.strictEqual(aborted.userMessage, '');

    // Verify backend 404 returns structured JSON with requestId and no stack trace
    const notFoundRes = await fetch(`${baseUrl}/non-existent-endpoint-check`);
    assert.strictEqual(notFoundRes.status, 404);
    const nfBody = (await notFoundRes.json()) as Record<string, unknown>;
    assert(typeof nfBody.requestId === 'string' && nfBody.requestId.length > 8, 'Missing requestId');
    assert(!('stack' in nfBody), 'Response must never expose stack trace');
    console.log('[PASS] Section 12: ErrorHandler (RU/EN/KY) + AllExceptionsFilter Request-ID verified');

    // 4. Section 13 & 14: Register always creates USER, Persistent HTTP-only Cookie, Refresh Rotation, Logout-All
    const regRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: testEmail,
        username: testUsername,
        displayName: 'Verify Listener',
        password: 'TestUser123!',
        confirmPassword: 'TestUser123!',
        role: 'ADMIN', // Attempt privilege escalation — must be ignored!
      }),
    });
    assert.strictEqual(regRes.status, 201, `Register failed: ${regRes.status}`);
    const regCookies = extractCookies(regRes.headers);
    const regBody = (await regRes.json()) as { user: { id: string; role: string }; ttlDays: number };
    testUserId = regBody.user.id;
    assert.strictEqual(regBody.user.role, 'USER', 'Registration MUST force Role.USER');
    assert.strictEqual(regBody.ttlDays, 30, 'Persistent session must default to 30 days');
    assert(regCookies.sonora_access_token?.raw.includes('HttpOnly'), 'Access cookie must be HttpOnly');
    assert(regCookies.sonora_refresh_token?.raw.includes('HttpOnly'), 'Refresh cookie must be HttpOnly');
    assert(regCookies.sonora_refresh_token?.raw.includes('Max-Age=2592000'), 'Refresh cookie must persist 30 days');

    // Access /auth/me with access cookie (simulates reload)
    const meRes = await fetch(`${baseUrl}/auth/me`, {
      headers: { Cookie: `sonora_access_token=${regCookies.sonora_access_token.value}` },
    });
    assert.strictEqual(meRes.status, 200);

    // Non-admin accessing /admin/analytics MUST get 403
    const forbiddenAdmin = await fetch(`${baseUrl}/admin/analytics`, {
      headers: { Cookie: `sonora_access_token=${regCookies.sonora_access_token.value}` },
    });
    assert.strictEqual(forbiddenAdmin.status, 403, 'USER must be blocked from /admin endpoints');

    // Refresh token rotation
    const refresh1 = await fetch(`${baseUrl}/auth/refresh`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `sonora_refresh_token=${regCookies.sonora_refresh_token.value}`,
      },
      body: JSON.stringify({}),
    });
    assert.strictEqual(refresh1.status, 200, 'Refresh rotation should succeed');
    const rotatedCookies = extractCookies(refresh1.headers);
    assert(
      rotatedCookies.sonora_refresh_token.value !== regCookies.sonora_refresh_token.value,
      'Refresh token must rotate to a new token',
    );

    // Reuse of old revoked refresh token MUST fail with 401 and revoke family!
    const reuseRes = await fetch(`${baseUrl}/auth/refresh`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `sonora_refresh_token=${regCookies.sonora_refresh_token.value}`,
      },
      body: JSON.stringify({}),
    });
    assert.strictEqual(reuseRes.status, 401, 'Reusing revoked refresh token must return 401');

    // Login again on 2 devices, then call POST /auth/logout-all
    const loginA = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, password: 'TestUser123!', rememberMe: true }),
    });
    assert.strictEqual(loginA.status, 200);
    const cookiesA = extractCookies(loginA.headers);

    const loginB = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, password: 'TestUser123!', rememberMe: true }),
    });
    assert.strictEqual(loginB.status, 200);
    const cookiesB = extractCookies(loginB.headers);

    const logoutAllRes = await fetch(`${baseUrl}/auth/logout-all`, {
      method: 'POST',
      headers: { Cookie: `sonora_access_token=${cookiesA.sonora_access_token.value}` },
    });
    assert.strictEqual(logoutAllRes.status, 200);

    // Both session A and session B refresh tokens must now be rejected (401)
    const afterAllA = await fetch(`${baseUrl}/auth/refresh`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `sonora_refresh_token=${cookiesA.sonora_refresh_token.value}`,
      },
      body: JSON.stringify({}),
    });
    const afterAllB = await fetch(`${baseUrl}/auth/refresh`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `sonora_refresh_token=${cookiesB.sonora_refresh_token.value}`,
      },
      body: JSON.stringify({}),
    });
    assert.strictEqual(afterAllA.status, 401, 'Session A must be revoked after logout-all');
    assert.strictEqual(afterAllB.status, 401, 'Session B must be revoked after logout-all');
    console.log('[PASS] Section 13: Persistent 30d HttpOnly cookies, rotation, reuse detection & logout-all verified');

    // 5. Section 14: Single-admin guard & role routing
    let promoteBlocked = false;
    try {
      await adminService.updateUser(admins[0].id, testUserId, { role: Role.ADMIN });
    } catch {
      promoteBlocked = true;
    }
    assert.strictEqual(promoteBlocked, true, 'Promoting a second ADMIN must be blocked');

    let demoteBlocked = false;
    try {
      await adminService.updateUser(admins[0].id, admins[0].id, { role: Role.USER });
    } catch {
      demoteBlocked = true;
    }
    assert.strictEqual(demoteBlocked, true, 'Demoting the sole ADMIN must be blocked');

    let deleteAdminBlocked = false;
    try {
      await usersService.deleteAccount(admins[0].id, 'any');
    } catch {
      deleteAdminBlocked = true;
    }
    assert.strictEqual(deleteAdminBlocked, true, 'Deleting the sole ADMIN must be blocked');

    assert.strictEqual(getDefaultRouteForRole('ADMIN'), '/admin');
    assert.strictEqual(getDefaultRouteForRole('ARTIST'), '/profile');
    assert.strictEqual(getDefaultRouteForRole('USER'), '/home');
    assert.strictEqual(resolvePostLoginRoute('USER', '/admin'), '/home');
    assert.strictEqual(resolvePostLoginRoute('ADMIN', '/admin'), '/admin');

    const loginPageSrc = fs.readFileSync(
      path.resolve(__dirname, '../../web/src/app/login/page.tsx'),
      'utf8',
    );
    assert(!loginPageSrc.includes('Seeded Accounts'), 'Seeded role buttons must be removed from /login');
    assert(!loginPageSrc.includes('fillDemo'), 'fillDemo helper must be removed from /login');
    console.log('[PASS] Section 14: Simplified login, role routing & single-admin security verified');
  } finally {
    if (testUserId) {
      await prisma.user.delete({ where: { id: testUserId } }).catch(() => {});
    }
    await app.close();
  }
}

main()
  .then(() => {
    console.log('\nALL SECTIONS 11-14 CHECKS PASSED!');
    process.exit(0);
  })
  .catch((err) => {
    console.error('VERIFICATION FAILED:', err);
    process.exit(1);
  });
