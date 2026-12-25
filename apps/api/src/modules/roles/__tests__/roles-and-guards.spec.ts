import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { PERMISSIONS, SYSTEM_ROLE_CODES } from '@sanad/shared';
import { describe, expect, it, vi } from 'vitest';
import type { AuditService } from '../../audit/audit.service.js';
import { AccountTypeGuard } from '../../auth/guards/account-type.guard.js';
import { PermissionsGuard } from '../../auth/guards/permissions.guard.js';
import type { PrismaService } from '../../database/prisma.service.js';
import { RolesService } from '../roles.service.js';

describe('RolesService security invariants', () => {
  const actor = {
    id: '01936a48-7c1b-7c2f-b1f8-000000000001',
    email: 'admin@sanad.local',
    fullName: 'Admin',
    accountType: 'STAFF' as const,
    roles: ['super_admin'],
    permissions: ['roles:manage', 'users:update'],
  };
  const ctx = { requestId: 'req-1', ipAddress: '127.0.0.1', userAgent: 'vitest' };

  it('blocks granting restricted beneficiary or admin permissions to the merchant role', async () => {
    const prisma = {
      role: {
        findUnique: vi.fn().mockResolvedValue({
          id: '01936a48-7c1b-7c2f-b1f8-000000000010',
          code: SYSTEM_ROLE_CODES.MERCHANT,
        }),
      },
    } as unknown as PrismaService;
    const audit = { log: vi.fn() } as unknown as AuditService;

    const service = new RolesService(prisma, audit);
    await expect(
      service.updateRolePermissions(
        '01936a48-7c1b-7c2f-b1f8-000000000010',
        { permissionCodes: [PERMISSIONS.BENEFICIARIES_READ] },
        actor,
        ctx,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('blocks removing roles:manage from super_admin to prevent accidental lockout', async () => {
    const prisma = {
      role: {
        findUnique: vi.fn().mockResolvedValue({
          id: '01936a48-7c1b-7c2f-b1f8-000000000020',
          code: SYSTEM_ROLE_CODES.SUPER_ADMIN,
        }),
      },
    } as unknown as PrismaService;
    const audit = { log: vi.fn() } as unknown as AuditService;

    const service = new RolesService(prisma, audit);
    await expect(
      service.updateRolePermissions(
        '01936a48-7c1b-7c2f-b1f8-000000000020',
        { permissionCodes: [PERMISSIONS.ORGANIZATION_READ] },
        actor,
        ctx,
      ),
    ).rejects.toThrow(BadRequestException);
  });
});

describe('AccountTypeGuard & PermissionsGuard deny-by-default', () => {
  function makeContext(user: unknown) {
    return {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({ user }),
      }),
    } as never;
  }

  it('denies MERCHANT accounts from STAFF/SYSTEM endpoints', () => {
    const reflector = {
      getAllAndOverride: vi
        .fn()
        .mockReturnValueOnce(false) // isPublic
        .mockReturnValueOnce(['STAFF', 'SYSTEM']), // allowedAccountTypes
    } as unknown as Reflector;

    const guard = new AccountTypeGuard(reflector);
    expect(() =>
      guard.canActivate(
        makeContext({
          id: '1',
          accountType: 'MERCHANT',
          permissions: [],
        }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('denies users lacking required granular permission', () => {
    const reflector = {
      getAllAndOverride: vi
        .fn()
        .mockReturnValueOnce(false)
        .mockReturnValueOnce([PERMISSIONS.AUDIT_LOGS_READ]),
    } as unknown as Reflector;

    const guard = new PermissionsGuard(reflector);
    expect(() =>
      guard.canActivate(
        makeContext({
          id: '1',
          accountType: 'STAFF',
          permissions: [PERMISSIONS.ORGANIZATION_READ],
        }),
      ),
    ).toThrow(ForbiddenException);
  });
});
