import 'reflect-metadata';
import assert from 'assert';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import cookieParser from 'cookie-parser';
import { Role } from '@prisma/client';
import { AppModule } from '../dist/app.module';
import { AllExceptionsFilter } from '../dist/common/filters/all-exceptions.filter';
import { PrismaService } from '../dist/prisma/prisma.service';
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
  const jwt = app.get(JwtService);
  const config = app.get(ConfigService);

  const createdUserIds: string[] = [];

  try {
    // 1. Audit existing accounts (never expose password hashes)
    const users = await prisma.user.findMany({
      select: { id: true, email: true, role: true, isActive: true, googleId: true },
      orderBy: { createdAt: 'asc' },
    });
    const admins = users.filter((u) => u.role === Role.ADMIN);
    assert.strictEqual(admins.length, 1, `Expected strictly 1 ADMIN, found ${admins.length}`);
    const soleAdmin = admins[0];
    console.log(`[PASS] Existing Admin Account: ${soleAdmin.email} (active=${soleAdmin.isActive}, total users=${users.length})`);

    // 2. Test LISTENER (USER) registration, login, routing, spoofed role rejection, /admin 403, password reset, refresh & logout
    const ts = Date.now();
    const listenerEmail = `listener_s14_${ts}@tunify.test`;
    const regUserRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: listenerEmail,
        username: `list_${ts.toString().slice(-8)}`,
        displayName: 'Test Listener',
        password: 'ListenerPass123!',
        confirmPassword: 'ListenerPass123!',
        role: 'ADMIN',
      }),
    });
    assert.strictEqual(regUserRes.status, 201);
    const regUser = (await regUserRes.json()) as { user: { id: string; role: Role } };
    createdUserIds.push(regUser.user.id);
    assert.strictEqual(regUser.user.role, Role.USER);

    const loginListener = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: listenerEmail, password: 'ListenerPass123!', rememberMe: true }),
    });
    assert.strictEqual(loginListener.status, 200);
    const listenerCookies = extractCookies(loginListener.headers);
    const loginListenerBody = (await loginListener.json()) as { user: { role: Role } };
    assert.strictEqual(loginListenerBody.user.role, Role.USER);
    assert.strictEqual(getDefaultRouteForRole(loginListenerBody.user.role), '/home');
    assert.strictEqual(resolvePostLoginRoute(loginListenerBody.user.role, '/admin'), '/home');

    // Attempt profile update with spoofed role -> must ignore role
    const patchProfile = await fetch(`${baseUrl}/users/me/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `sonora_access_token=${listenerCookies.sonora_access_token.value}`,
      },
      body: JSON.stringify({ displayName: 'Updated Listener', role: 'ADMIN' }),
    });
    assert.strictEqual(patchProfile.status, 200);
    const listenerDbAfter = await prisma.user.findUnique({ where: { id: regUser.user.id } });
    assert.strictEqual(listenerDbAfter?.role, Role.USER, 'User must not be able to change own role');

    // Listener blocked on ALL admin endpoints
    for (const ep of ['/admin/analytics', '/admin/users', '/admin/playlists', '/admin/reports', '/admin/audit-logs', '/lyrics/admin/queue']) {
      const r = await fetch(`${baseUrl}${ep}`, {
        headers: { Cookie: `sonora_access_token=${listenerCookies.sonora_access_token.value}` },
      });
      assert.strictEqual(r.status, 403, `Listener must get 403 on ${ep}, got ${r.status}`);
    }

    // Secure password reset flow
    const forgotRes = await fetch(`${baseUrl}/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: listenerEmail }),
    });
    assert.strictEqual(forgotRes.status, 200);
    const forgotBody = (await forgotRes.json()) as { devResetToken?: string };
    assert(forgotBody.devResetToken, 'Dev reset token should be returned in non-prod mode');

    const resetRes = await fetch(`${baseUrl}/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: forgotBody.devResetToken, newPassword: 'NewSecurePass456!' }),
    });
    assert.strictEqual(resetRes.status, 200);

    const oldPassLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: listenerEmail, password: 'ListenerPass123!' }),
    });
    assert.strictEqual(oldPassLogin.status, 401, 'Old password must fail after reset');

    const newPassLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: listenerEmail, password: 'NewSecurePass456!' }),
    });
    assert.strictEqual(newPassLogin.status, 200, 'New password must succeed after reset');
    console.log('[PASS] LISTENER (USER): login, /home routing, /admin 403, spoofed-role guard & password reset verified');

    // 3. Test ARTIST login, /profile routing, /admin 403, refresh & logout
    const artistEmail = `artist_s14_${ts}@tunify.test`;
    const regArtistRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: artistEmail,
        username: `art_${ts.toString().slice(-8)}`,
        displayName: 'Test Artist',
        password: 'ArtistPass123!',
        confirmPassword: 'ArtistPass123!',
      }),
    });
    assert.strictEqual(regArtistRes.status, 201);
    const regArtist = (await regArtistRes.json()) as { user: { id: string } };
    createdUserIds.push(regArtist.user.id);
    // Assign ARTIST role via DB (simulating existing artist account)
    await prisma.user.update({ where: { id: regArtist.user.id }, data: { role: Role.ARTIST } });

    const loginArtist = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: artistEmail, password: 'ArtistPass123!', rememberMe: true }),
    });
    assert.strictEqual(loginArtist.status, 200);
    const artistCookies = extractCookies(loginArtist.headers);
    const artistBody = (await loginArtist.json()) as { user: { role: Role } };
    assert.strictEqual(artistBody.user.role, Role.ARTIST);
    assert.strictEqual(getDefaultRouteForRole(artistBody.user.role), '/profile');
    assert.strictEqual(resolvePostLoginRoute(artistBody.user.role, '/admin'), '/profile');

    for (const ep of ['/admin/analytics', '/admin/users', '/lyrics/admin/queue']) {
      const r = await fetch(`${baseUrl}${ep}`, {
        headers: { Cookie: `sonora_access_token=${artistCookies.sonora_access_token.value}` },
      });
      assert.strictEqual(r.status, 403, `Artist must get 403 on ${ep}`);
    }
    const artistCacheAttempt = await fetch(`${baseUrl}/admin/cache/clear-search`, {
      method: 'POST',
      headers: { Cookie: `sonora_access_token=${artistCookies.sonora_access_token.value}` },
    });
    assert.strictEqual(artistCacheAttempt.status, 403, 'Artist must get 403 on admin cache actions');

    // Refresh & logout for artist
    const artistRefresh = await fetch(`${baseUrl}/auth/refresh`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `sonora_refresh_token=${artistCookies.sonora_refresh_token.value}`,
      },
      body: JSON.stringify({}),
    });
    assert.strictEqual(artistRefresh.status, 200);
    const artistRefreshedCookies = extractCookies(artistRefresh.headers);

    const artistLogout = await fetch(`${baseUrl}/auth/logout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `sonora_refresh_token=${artistRefreshedCookies.sonora_refresh_token.value}`,
      },
      body: JSON.stringify({}),
    });
    assert.strictEqual(artistLogout.status, 200);

    const artistAfterLogout = await fetch(`${baseUrl}/auth/refresh`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `sonora_refresh_token=${artistRefreshedCookies.sonora_refresh_token.value}`,
      },
      body: JSON.stringify({}),
    });
    assert.strictEqual(artistAfterLogout.status, 401, 'Revoked artist session must return 401');
    console.log('[PASS] ARTIST: login, /profile routing, /admin 403, refresh & logout verified');

    // 4. Test ADMIN full access & single-admin HTTP protection (using signed access JWT for sole admin without touching password)
    const accessSecret = config.get<string>(
      'JWT_ACCESS_SECRET',
      'sonora-dev-access-secret-key-at-least-32-characters-long',
    );
    const adminAccessJwt = await jwt.signAsync(
      { sub: soleAdmin.id, email: soleAdmin.email, role: soleAdmin.role },
      { secret: accessSecret, expiresIn: '5m' },
    );
    assert.strictEqual(getDefaultRouteForRole(soleAdmin.role), '/admin');
    assert.strictEqual(resolvePostLoginRoute(soleAdmin.role, null), '/admin');

    const adminMe = await fetch(`${baseUrl}/auth/me`, {
      headers: { Cookie: `sonora_access_token=${adminAccessJwt}` },
    });
    assert.strictEqual(adminMe.status, 200);
    const adminMeBody = (await adminMe.json()) as { email: string; role: Role };
    assert.strictEqual(adminMeBody.email, soleAdmin.email);
    assert.strictEqual(adminMeBody.role, Role.ADMIN);

    for (const ep of ['/admin/analytics', '/admin/users', '/admin/playlists', '/admin/reports', '/admin/audit-logs', '/lyrics/admin/queue']) {
      const r = await fetch(`${baseUrl}${ep}`, {
        headers: { Cookie: `sonora_access_token=${adminAccessJwt}` },
      });
      assert.strictEqual(r.status, 200, `Admin must have 200 access on ${ep}, got ${r.status}`);
    }

    // Admin cannot create a second admin over HTTP
    const promoteAttempt = await fetch(`${baseUrl}/admin/users/${regUser.user.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `sonora_access_token=${adminAccessJwt}`,
      },
      body: JSON.stringify({ role: 'ADMIN' }),
    });
    assert.strictEqual(promoteAttempt.status, 403, 'Promoting second ADMIN via HTTP must return 403');
    const promoteBody = (await promoteAttempt.json()) as { errorCode?: string };
    assert.strictEqual(promoteBody.errorCode, 'SINGLE_ADMIN_PROTECTED');

    // Admin cannot demote or deactivate sole admin over HTTP
    const demoteAttempt = await fetch(`${baseUrl}/admin/users/${soleAdmin.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `sonora_access_token=${adminAccessJwt}`,
      },
      body: JSON.stringify({ role: 'USER', isActive: false }),
    });
    assert.strictEqual(demoteAttempt.status, 403, 'Demoting sole ADMIN via HTTP must return 403');
    console.log(`[PASS] ADMIN (${soleAdmin.email}): /admin routing, full admin API access & single-admin protection verified`);
  } finally {
    for (const id of createdUserIds) {
      await prisma.user.delete({ where: { id } }).catch(() => {});
    }
    await app.close();
  }
}

main()
  .then(() => {
    console.log('\nALL SECTION 14 ROLE & SECURITY TESTS PASSED!');
    process.exit(0);
  })
  .catch((err) => {
    console.error('SECTION 14 TEST FAILED:', err);
    process.exit(1);
  });
