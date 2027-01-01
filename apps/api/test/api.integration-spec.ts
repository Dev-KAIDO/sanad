import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  CSRF_HEADER_NAME,
  CSRF_HEADER_VALUE,
  PERMISSIONS,
  REFRESH_COOKIE_NAME,
  REQUEST_ID_HEADER,
  SYSTEM_ROLE_CODES,
} from '@sanad/shared';
import cookieParser from 'cookie-parser';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/modules/database/prisma.service.js';

const testDbUrl = process.env['TEST_DATABASE_URL'];
const describeIfDb = testDbUrl ? describe : describe.skip;

const ALLOWED_ORIGIN = 'http://localhost:5173';
const ADMIN_EMAIL = process.env['BOOTSTRAP_ADMIN_EMAIL'];
const ADMIN_PASSWORD = process.env['BOOTSTRAP_ADMIN_PASSWORD'];

function extractRefreshCookie(setCookieHeader: string[] | string | undefined): string {
  const cookies = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : setCookieHeader
      ? [setCookieHeader]
      : [];
  const target = cookies.find((c) => c.startsWith(`${REFRESH_COOKIE_NAME}=`));
  if (!target) {
    throw new Error(`Missing ${REFRESH_COOKIE_NAME} cookie in Set-Cookie header`);
  }
  return target.split(';')[0] ?? '';
}

describeIfDb('SANAD API Live PostgreSQL Integration Tests', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let adminAccessToken: string;
  let adminRefreshCookie: string;

  beforeAll(async () => {
    if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
      throw new Error(
        'BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD must be set for integration tests.',
      );
    }

    process.env['DATABASE_URL'] = testDbUrl;
    process.env['NODE_ENV'] = 'test';
    process.env['LOG_LEVEL'] = 'silent';
    process.env['JWT_ACCESS_SECRET'] = 'integration-test-secret-minimum-32-chars-long-0001';
    process.env['CORS_ORIGINS'] = ALLOWED_ORIGIN;
    process.env['COOKIE_SECURE'] = 'false';
    process.env['AUTH_RATE_LIMIT_MAX'] = '100';
    process.env['AUTH_MAX_FAILED_LOGINS'] = '5';
    process.env['AUTH_LOCKOUT_MINUTES'] = '15';

    const { AppModule } = await import('../src/app.module.js');
    const { PrismaService: PrismaSvc } = await import('../src/modules/database/prisma.service.js');

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    await app.init();

    prisma = app.get(PrismaSvc);

    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD })
      .expect(200);

    adminAccessToken = loginRes.body.accessToken;
    adminRefreshCookie = extractRefreshCookie(loginRes.headers['set-cookie']);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('serves public liveness and readiness probes with live PostgreSQL connection', async () => {
    const live = await request(app.getHttpServer()).get('/api/v1/health/live').expect(200);
    expect(live.body.status).toBe('ok');

    const ready = await request(app.getHttpServer()).get('/api/v1/health/ready').expect(200);
    expect(ready.body.database).toBe('connected');
    expect(ready.body.arabicSearch).toBeDefined();
    expect(ready.body.arabicSearch.status).toBe('ok');
    expect(ready.body.arabicSearch.pgTrgmInstalled).toBe(true);
    expect(ready.body.arabicSearch.trigramCount).toBeGreaterThanOrEqual(5);
    expect(ready.body.arabicSearch.similarity).toBeGreaterThanOrEqual(0.5);
  });

  it('denies unauthenticated access with RFC 9457 ProblemDetails and rejects extra fields', async () => {
    const unauth = await request(app.getHttpServer())
      .get('/api/v1/users')
      .set(REQUEST_ID_HEADER, 'integration-req-01')
      .expect(401);

    expect(unauth.headers['content-type']).toContain('application/problem+json');
    expect(unauth.body.status).toBe(401);
    expect(unauth.body.requestId).toBeDefined();

    const extra = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: ADMIN_EMAIL, password: 'Password1234', extraField: true })
      .expect(400);

    expect(extra.body.status).toBe(400);
    expect(extra.body.errors).toBeDefined();
  });

  it('enforces strict CSRF & Origin protections on cookie-authenticated refresh and logout', async () => {
    // Disallowed origin with cookie + CSRF header
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Origin', 'https://evil.example')
      .set(CSRF_HEADER_NAME, CSRF_HEADER_VALUE)
      .set('Cookie', adminRefreshCookie)
      .expect(403);

    // Origin: null
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Origin', 'null')
      .set(CSRF_HEADER_NAME, CSRF_HEADER_VALUE)
      .set('Cookie', adminRefreshCookie)
      .expect(403);

    // Missing both Origin and Referer
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set(CSRF_HEADER_NAME, CSRF_HEADER_VALUE)
      .set('Cookie', adminRefreshCookie)
      .expect(403);

    // Missing CSRF custom header on allowed origin
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Origin', ALLOWED_ORIGIN)
      .set('Cookie', adminRefreshCookie)
      .expect(403);

    // Sec-Fetch-Site: cross-site on logout
    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Origin', ALLOWED_ORIGIN)
      .set('Sec-Fetch-Site', 'cross-site')
      .set(CSRF_HEADER_NAME, CSRF_HEADER_VALUE)
      .set('Cookie', adminRefreshCookie)
      .expect(403);

    // Valid Referer fallback + CSRF header succeeds and rotates token
    const refreshed = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Referer', `${ALLOWED_ORIGIN}/users`)
      .set(CSRF_HEADER_NAME, CSRF_HEADER_VALUE)
      .set('Cookie', adminRefreshCookie)
      .expect(200);

    expect(refreshed.body.accessToken).toBeTruthy();
    const rotatedCookie = extractRefreshCookie(refreshed.headers['set-cookie']);

    // Create a disposable session to test reuse detection without killing admin session
    const disposableLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD })
      .expect(200);
    const oldCookie = extractRefreshCookie(disposableLogin.headers['set-cookie']);

    const rot = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Origin', ALLOWED_ORIGIN)
      .set(CSRF_HEADER_NAME, CSRF_HEADER_VALUE)
      .set('Cookie', oldCookie)
      .expect(200);
    const newCookie = extractRefreshCookie(rot.headers['set-cookie']);

    // Replay old rotated token => reuse detected, family revoked
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Origin', ALLOWED_ORIGIN)
      .set(CSRF_HEADER_NAME, CSRF_HEADER_VALUE)
      .set('Cookie', oldCookie)
      .expect(401);

    // Subsequent refresh using the rotated sibling token MUST now fail too
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Origin', ALLOWED_ORIGIN)
      .set(CSRF_HEADER_NAME, CSRF_HEADER_VALUE)
      .set('Cookie', newCookie)
      .expect(401);

    // Valid logout clears cookie and revokes session
    const logoutLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD })
      .expect(200);
    const logoutCookie = extractRefreshCookie(logoutLogin.headers['set-cookie']);

    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Origin', ALLOWED_ORIGIN)
      .set(CSRF_HEADER_NAME, CSRF_HEADER_VALUE)
      .set('Cookie', logoutCookie)
      .expect(204);

    // Reusing logged-out cookie fails
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Origin', ALLOWED_ORIGIN)
      .set(CSRF_HEADER_NAME, CSRF_HEADER_VALUE)
      .set('Cookie', logoutCookie)
      .expect(401);

    adminRefreshCookie = rotatedCookie;
    adminAccessToken = refreshed.body.accessToken;
  });

  it('allows exactly one winner under 5 simultaneous refresh-token rotation attempts', async () => {
    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD })
      .expect(200);
    const sharedCookie = extractRefreshCookie(loginRes.headers['set-cookie']);

    // Note on fail-closed reuse detection:
    // If all 4 losers read the row before the winner commits, the transactional updateMany guard
    // rolls back their inserts and leaves activeInFamily === 1 (winner stays valid).
    // If any trailing racing request reads the row AFTER commit, it is indistinguishable from a
    // stolen-token replay and intentionally revokes the entire winning family (activeInFamily === 0)
    // while recording auth.refresh_token_reuse_detected with tokenFamilyId in audit_logs.
    const results = await Promise.all(
      Array.from({ length: 5 }).map(() =>
        request(app.getHttpServer())
          .post('/api/v1/auth/refresh')
          .set('Origin', ALLOWED_ORIGIN)
          .set(CSRF_HEADER_NAME, CSRF_HEADER_VALUE)
          .set('Cookie', sharedCookie),
      ),
    );

    const winners = results.filter((r) => r.status === 200);
    const losers = results.filter((r) => r.status === 401);
    expect(winners.length).toBe(1);
    expect(losers.length).toBe(4);

    // Winner cookie must continue to rotate cleanly with zero leaked sibling sessions.
    const winnerCookie = extractRefreshCookie(winners[0]!.headers['set-cookie']);
    const rawWinnerToken = winnerCookie.slice(`${REFRESH_COOKIE_NAME}=`.length);
    const { PasswordService } = await import('../src/modules/auth/password.service.js');
    const winnerHash = new PasswordService().hashToken(rawWinnerToken);
    const winnerRow = await prisma.userSession.findUniqueOrThrow({
      where: { refreshTokenHash: winnerHash },
      select: { tokenFamilyId: true, revokedReason: true },
    });

    const activeInFamily = await prisma.userSession.count({
      where: { tokenFamilyId: winnerRow.tokenFamilyId, revokedAt: null },
    });
    const totalInFamily = await prisma.userSession.count({
      where: { tokenFamilyId: winnerRow.tokenFamilyId },
    });
    // Only the initial login session (revoked) + the single winning rotated session; zero leaked loser inserts.
    expect(totalInFamily).toBe(2);

    if (activeInFamily === 0) {
      // A trailing racing request saw the already-rotated token and triggered reuse detection.
      expect(winnerRow.revokedReason).toBe('reuse_detected');
      const reuseAudit = await prisma.auditLog.count({
        where: {
          action: 'auth.refresh_token_reuse_detected',
          metadata: { path: ['tokenFamilyId'], equals: winnerRow.tokenFamilyId },
        },
      });
      expect(reuseAudit).toBeGreaterThanOrEqual(1);
    } else {
      // All 4 racing losers hit the transactional updateMany guard and rolled back cleanly.
      expect(activeInFamily).toBe(1);
      await request(app.getHttpServer())
        .post('/api/v1/auth/logout')
        .set('Origin', ALLOWED_ORIGIN)
        .set(CSRF_HEADER_NAME, CSRF_HEADER_VALUE)
        .set('Cookie', winnerCookie)
        .expect(204);
    }
  });

  it('locks account atomically under 8 simultaneous failed login attempts', async () => {
    const rolesRes = await request(app.getHttpServer())
      .get('/api/v1/roles')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .expect(200);
    const auditorRole = rolesRes.body.find(
      (r: { code: string }) => r.code === SYSTEM_ROLE_CODES.AUDITOR,
    );

    const email = `lockout-${Date.now()}@sanad.local`;
    const password = 'ValidLockoutPassword123';
    const created = await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({
        email,
        fullName: 'Lockout Test User',
        password,
        accountType: 'STAFF',
        roleIds: [auditorRole.id],
        mustChangePassword: false,
      })
      .expect(201);

    const attempts = await Promise.all(
      Array.from({ length: 8 }).map(() =>
        request(app.getHttpServer())
          .post('/api/v1/auth/login')
          .send({ email, password: 'WrongPassword999!' }),
      ),
    );
    expect(attempts.every((r) => r.status === 401)).toBe(true);

    const dbUser = await prisma.user.findUniqueOrThrow({
      where: { id: created.body.id },
      select: { failedLoginCount: true, lockedUntil: true },
    });
    expect(dbUser.lockedUntil).not.toBeNull();
    expect(dbUser.lockedUntil!.getTime()).toBeGreaterThan(Date.now());
    expect(dbUser.failedLoginCount).toBe(0);

    // Even the VALID password MUST be rejected while account is locked
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(401);

    const lockAudits = await prisma.auditLog.count({
      where: { entityId: created.body.id, action: 'auth.account_locked' },
    });
    expect(lockAudits).toBe(1);
  });

  it('revokes access JWT and refresh sessions on disable, role change, permission change, and password change/reset', async () => {
    const rolesRes = await request(app.getHttpServer())
      .get('/api/v1/roles')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .expect(200);
    const auditorRole = rolesRes.body.find(
      (r: { code: string }) => r.code === SYSTEM_ROLE_CODES.AUDITOR,
    );
    const regRole = rolesRes.body.find(
      (r: { code: string }) => r.code === SYSTEM_ROLE_CODES.REGISTRATION_STAFF,
    );

    const customRoleRes = await request(app.getHttpServer())
      .post('/api/v1/roles')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({
        code: `temp_role_${Date.now().toString().slice(-6)}`,
        nameAr: 'دور اختباري',
        nameEn: 'Temp Test Role',
        permissionCodes: [PERMISSIONS.ORGANIZATION_READ],
      })
      .expect(201);

    const email = `revoke-${Date.now()}@sanad.local`;
    const initialPassword = 'InitialPassword123';
    const userRes = await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({
        email,
        fullName: 'Revocation Test User',
        password: initialPassword,
        accountType: 'STAFF',
        roleIds: [customRoleRes.body.id],
        mustChangePassword: false,
      })
      .expect(201);
    const userId = userRes.body.id as string;

    const loginAs = async (pw: string) => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password: pw })
        .expect(200);
      return {
        accessToken: res.body.accessToken as string,
        cookie: extractRefreshCookie(res.headers['set-cookie']),
      };
    };

    // 1. Role permission change revokes active access JWT and refresh cookie
    const s1 = await loginAs(initialPassword);
    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${s1.accessToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .put(`/api/v1/roles/${customRoleRes.body.id}/permissions`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ permissionCodes: [PERMISSIONS.ORGANIZATION_READ, PERMISSIONS.USERS_READ] })
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${s1.accessToken}`)
      .expect(401);
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Origin', ALLOWED_ORIGIN)
      .set(CSRF_HEADER_NAME, CSRF_HEADER_VALUE)
      .set('Cookie', s1.cookie)
      .expect(401);

    // 2. User role change revokes active access JWT and refresh cookie
    const s2 = await loginAs(initialPassword);
    await request(app.getHttpServer())
      .patch(`/api/v1/users/${userId}`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ roleIds: [auditorRole.id, regRole.id] })
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${s2.accessToken}`)
      .expect(401);
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Origin', ALLOWED_ORIGIN)
      .set(CSRF_HEADER_NAME, CSRF_HEADER_VALUE)
      .set('Cookie', s2.cookie)
      .expect(401);

    // 3. Self password change revokes active access JWT and refresh cookie
    const s3 = await loginAs(initialPassword);
    const secondPassword = 'ChangedPassword456';
    await request(app.getHttpServer())
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${s3.accessToken}`)
      .send({ currentPassword: initialPassword, newPassword: secondPassword })
      .expect(204);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${s3.accessToken}`)
      .expect(401);
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Origin', ALLOWED_ORIGIN)
      .set(CSRF_HEADER_NAME, CSRF_HEADER_VALUE)
      .set('Cookie', s3.cookie)
      .expect(401);

    // 4. Admin password reset revokes active access JWT and refresh cookie
    const s4 = await loginAs(secondPassword);
    const resetPassword = 'ResetPassword789';
    await request(app.getHttpServer())
      .post(`/api/v1/users/${userId}/reset-password`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ newPassword: resetPassword, mustChangePassword: true })
      .expect(204);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${s4.accessToken}`)
      .expect(401);

    // 5. Account disable revokes active access JWT and refresh cookie
    const s5 = await loginAs(resetPassword);
    await request(app.getHttpServer())
      .patch(`/api/v1/users/${userId}`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ isActive: false })
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${s5.accessToken}`)
      .expect(401);
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Origin', ALLOWED_ORIGIN)
      .set(CSRF_HEADER_NAME, CSRF_HEADER_VALUE)
      .set('Cookie', s5.cookie)
      .expect(401);
  });

  it('enforces merchant isolation at runtime and blocks assigning forbidden permissions', async () => {
    const rolesRes = await request(app.getHttpServer())
      .get('/api/v1/roles')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .expect(200);
    const merchantRole = rolesRes.body.find(
      (r: { code: string }) => r.code === SYSTEM_ROLE_CODES.MERCHANT,
    );

    await request(app.getHttpServer())
      .put(`/api/v1/roles/${merchantRole.id}/permissions`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ permissionCodes: [PERMISSIONS.BENEFICIARIES_READ] })
      .expect(400);

    const merchantEmail = `merchant-${Date.now()}@sanad.local`;
    const merchantPassword = 'MerchantPassword123';
    await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({
        email: merchantEmail,
        fullName: 'Isolated Merchant',
        password: merchantPassword,
        accountType: 'MERCHANT',
        roleIds: [merchantRole.id],
      })
      .expect(201);

    const mLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: merchantEmail, password: merchantPassword })
      .expect(200);
    const mToken = mLogin.body.accessToken as string;

    await request(app.getHttpServer())
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${mToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/roles')
      .set('Authorization', `Bearer ${mToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${mToken}`)
      .expect(403);
  });

  it('rejects UPDATE, DELETE, and TRUNCATE on audit_logs at PostgreSQL level', async () => {
    const client = new pg.Client({ connectionString: testDbUrl });
    await client.connect();
    try {
      const insert = await client.query<{ id: string }>(
        `INSERT INTO "audit_logs" ("action", "entity_type", "entity_id") VALUES ('test.immutable_probe', 'system', '1') RETURNING "id"`,
      );
      const insertedId = insert.rows[0]?.id;
      expect(insertedId).toBeTruthy();

      await expect(
        client.query(`UPDATE "audit_logs" SET "action" = 'tampered' WHERE "id" = $1`, [insertedId]),
      ).rejects.toMatchObject({ code: '42501' });

      await expect(
        client.query(`DELETE FROM "audit_logs" WHERE "id" = $1`, [insertedId]),
      ).rejects.toMatchObject({ code: '42501' });

      await expect(client.query(`TRUNCATE TABLE "audit_logs"`)).rejects.toMatchObject({
        code: '42501',
      });
    } finally {
      await client.end();
    }
  });

  it('returns deterministic non-overlapping pages for keyset cursor endpoints', async () => {
    const page1 = await request(app.getHttpServer())
      .get('/api/v1/audit-logs/cursor?limit=2')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .expect(200);

    expect(page1.body.data.length).toBe(2);
    expect(page1.body.meta.hasMore).toBe(true);
    expect(page1.body.meta.nextCursor).toBeTruthy();

    const page2 = await request(app.getHttpServer())
      .get(
        `/api/v1/audit-logs/cursor?limit=2&cursor=${encodeURIComponent(page1.body.meta.nextCursor)}`,
      )
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .expect(200);

    const ids1 = new Set(page1.body.data.map((r: { id: string }) => r.id));
    for (const row of page2.body.data) {
      expect(ids1.has(row.id)).toBe(false);
    }

    // Prefix filter works
    const filtered = await request(app.getHttpServer())
      .get('/api/v1/audit-logs/cursor?limit=5&action=auth.')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .expect(200);
    expect(filtered.body.data.length).toBeGreaterThan(0);
    expect(filtered.body.data.every((r: { action: string }) => r.action.startsWith('auth.'))).toBe(
      true,
    );

    // Invalid cursor rejected with 400
    await request(app.getHttpServer())
      .get('/api/v1/audit-logs/cursor?cursor=bad-cursor')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .expect(400);

    // Users cursor endpoint works
    const usersPage = await request(app.getHttpServer())
      .get('/api/v1/users/cursor?limit=2')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .expect(200);
    expect(usersPage.body.data.length).toBeGreaterThan(0);
  });
});
