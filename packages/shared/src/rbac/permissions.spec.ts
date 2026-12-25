import { describe, expect, it } from 'vitest';
import {
  PERMISSIONS,
  PERMISSION_CATALOG,
  SYSTEM_ROLE_BLUEPRINTS,
  SYSTEM_ROLE_CODES,
  findForbiddenMerchantPermissions,
} from './permissions.js';

describe('RBAC permission catalog & merchant isolation invariants', () => {
  it('contains unique permission codes', () => {
    const codes = PERMISSION_CATALOG.map((p) => p.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it('ensures the merchant role blueprint holds zero forbidden permissions', () => {
    const merchantRole = SYSTEM_ROLE_BLUEPRINTS.find(
      (role) => role.code === SYSTEM_ROLE_CODES.MERCHANT,
    );
    expect(merchantRole).toBeDefined();
    expect(merchantRole?.isMerchantScoped).toBe(true);
    expect(findForbiddenMerchantPermissions(merchantRole?.permissionCodes ?? [])).toEqual([]);
  });

  it('rejects unrestricted beneficiary, user, role, and audit permissions for merchants', () => {
    const rejected = findForbiddenMerchantPermissions([
      PERMISSIONS.BENEFICIARIES_READ,
      PERMISSIONS.BENEFICIARIES_WRITE,
      PERMISSIONS.USERS_READ,
      PERMISSIONS.ROLES_MANAGE,
      PERMISSIONS.AUDIT_LOGS_READ,
      'unknown:permission',
      PERMISSIONS.MERCHANT_VOUCHERS_REDEEM_SCOPED,
    ]);

    expect(rejected).toEqual([
      PERMISSIONS.BENEFICIARIES_READ,
      PERMISSIONS.BENEFICIARIES_WRITE,
      PERMISSIONS.USERS_READ,
      PERMISSIONS.ROLES_MANAGE,
      PERMISSIONS.AUDIT_LOGS_READ,
      'unknown:permission',
    ]);
  });
});
