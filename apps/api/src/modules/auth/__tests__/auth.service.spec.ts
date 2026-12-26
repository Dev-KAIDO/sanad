import { UnauthorizedException } from '@nestjs/common';
import type { JwtService } from '@nestjs/jwt';
import { describe, expect, it, vi } from 'vitest';
import type { AuditService } from '../../audit/audit.service.js';
import type { AppEnv } from '../../config/config.tokens.js';
import type { PrismaService } from '../../database/prisma.service.js';
import { AuthService } from '../auth.service.js';
import { PasswordService } from '../password.service.js';

describe('AuthService security behaviors (unit)', () => {
  const env = {
    JWT_ACCESS_TTL_SECONDS: 900,
    REFRESH_TOKEN_TTL_DAYS: 7,
    AUTH_MAX_FAILED_LOGINS: 5,
    AUTH_LOCKOUT_MINUTES: 15,
  } as AppEnv;
  const ctx = { requestId: 'req-auth-1', ipAddress: '127.0.0.1', userAgent: 'vitest' };

  it('revokes entire token family and logs audit alert on revoked refresh token reuse', async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 2 });
    const tx = { userSession: { updateMany } };
    const prisma = {
      userSession: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'sess-old',
          userId: 'user-1',
          tokenFamilyId: 'fam-1',
          expiresAt: new Date(Date.now() + 60_000),
          revokedAt: new Date(Date.now() - 10_000),
          user: {
            id: 'user-1',
            email: 'admin@sanad.local',
            fullName: 'Admin',
            accountType: 'STAFF',
            isActive: true,
            mustChangePassword: false,
            sessionVersion: 1,
            deletedAt: null,
            userRoles: [],
          },
        }),
      },
      $transaction: vi.fn(async (cb: (t: unknown) => unknown) => cb(tx)),
    } as unknown as PrismaService;
    const audit = { log: vi.fn().mockResolvedValue(undefined) } as unknown as AuditService;
    const jwt = { signAsync: vi.fn() } as unknown as JwtService;

    const service = new AuthService(prisma, jwt, new PasswordService(), audit, env);

    await expect(service.refresh('replayed-token', ctx)).rejects.toThrow(UnauthorizedException);
    expect(updateMany).toHaveBeenCalledWith({
      where: { tokenFamilyId: 'fam-1', revokedAt: null },
      data: expect.objectContaining({ revokedReason: 'reuse_detected' }),
    });
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'auth.refresh_token_reuse_detected',
        actorUserId: 'user-1',
      }),
      tx,
    );
  });

  it('uses atomic SQL update and logs auth.account_locked when threshold is reached', async () => {
    const passwordService = new PasswordService();
    const realHash = await passwordService.hashPassword('CorrectPassword123');
    const queryRaw = vi.fn().mockResolvedValue([
      {
        failedAttempts: 5,
        lockedUntil: new Date(Date.now() + 15 * 60_000),
      },
    ]);
    const tx = { $queryRaw: queryRaw };

    const prisma = {
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: '01936a48-7c1b-7c2f-b1f8-000000000001',
          email: 'staff@sanad.local',
          passwordHash: realHash,
          fullName: 'Staff',
          accountType: 'STAFF',
          isActive: true,
          mustChangePassword: false,
          sessionVersion: 1,
          failedLoginCount: 4,
          lockedUntil: null,
          deletedAt: null,
          userRoles: [],
        }),
      },
      $transaction: vi.fn(async (cb: (t: unknown) => unknown) => cb(tx)),
    } as unknown as PrismaService;
    const audit = { log: vi.fn().mockResolvedValue(undefined) } as unknown as AuditService;
    const jwt = { signAsync: vi.fn() } as unknown as JwtService;

    const service = new AuthService(prisma, jwt, passwordService, audit, env);

    await expect(
      service.login({ email: 'staff@sanad.local', password: 'WrongPassword123' }, ctx),
    ).rejects.toThrow(UnauthorizedException);

    expect(queryRaw).toHaveBeenCalledTimes(1);
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'auth.account_locked',
        metadata: expect.objectContaining({ failedAttempts: 5 }),
      }),
      tx,
    );
  });

  it('increments sessionVersion and revokes all sessions on changePassword', async () => {
    const passwordService = new PasswordService();
    const currentHash = await passwordService.hashPassword('OldPassword123');
    const userUpdate = vi.fn().mockResolvedValue({});
    const sessionUpdateMany = vi.fn().mockResolvedValue({ count: 2 });
    const tx = {
      user: { update: userUpdate },
      userSession: { updateMany: sessionUpdateMany },
    };
    const prisma = {
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'user-pw',
          passwordHash: currentHash,
          isActive: true,
          deletedAt: null,
        }),
      },
      $transaction: vi.fn(async (cb: (t: unknown) => unknown) => cb(tx)),
    } as unknown as PrismaService;
    const audit = { log: vi.fn().mockResolvedValue(undefined) } as unknown as AuditService;
    const jwt = { signAsync: vi.fn() } as unknown as JwtService;

    const service = new AuthService(prisma, jwt, passwordService, audit, env);
    await service.changePassword(
      'user-pw',
      { currentPassword: 'OldPassword123', newPassword: 'NewStrongPassword456' },
      ctx,
    );

    expect(userUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'user-pw' },
        data: expect.objectContaining({
          mustChangePassword: false,
          sessionVersion: { increment: 1 },
        }),
      }),
    );
    expect(sessionUpdateMany).toHaveBeenCalledWith({
      where: { userId: 'user-pw', revokedAt: null },
      data: expect.objectContaining({ revokedReason: 'password_changed' }),
    });
  });
});
