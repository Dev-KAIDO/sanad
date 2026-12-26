export interface PermissionDefinition {
  readonly code: string;
  readonly module: string;
  readonly nameAr: string;
  readonly nameEn: string;
  /** Reserved permissions are cataloged for future phases and not yet bound to active endpoints. */
  readonly isReserved: boolean;
  /** If true, this permission must NEVER be granted to MERCHANT roles/accounts. */
  readonly forbiddenForMerchants: boolean;
}

export const PERMISSIONS = {
  // Phase 1 active permissions
  ORGANIZATION_READ: 'organization:read',
  ORGANIZATION_MANAGE: 'organization:manage',
  USERS_READ: 'users:read',
  USERS_CREATE: 'users:create',
  USERS_UPDATE: 'users:update',
  ROLES_READ: 'roles:read',
  ROLES_MANAGE: 'roles:manage',
  AUDIT_LOGS_READ: 'audit_logs:read',

  // Reserved catalog permissions (future phases — documented for least-privilege boundaries)
  BENEFICIARIES_READ: 'beneficiaries:read',
  BENEFICIARIES_WRITE: 'beneficiaries:write',
  BENEFICIARIES_MERGE_REVIEW: 'beneficiaries:merge_review',
  DISTRIBUTION_READ: 'distribution:read',
  DISTRIBUTION_REDEEM: 'distribution:redeem',
  INVENTORY_READ: 'inventory:read',
  INVENTORY_MANAGE: 'inventory:manage',
  MERCHANT_PORTAL_ACCESS: 'merchant_portal:access',
  MERCHANT_VOUCHERS_REDEEM_SCOPED: 'merchant_vouchers:redeem_scoped',
} as const;

export type PermissionCode = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const PERMISSION_CATALOG: readonly PermissionDefinition[] = [
  {
    code: PERMISSIONS.ORGANIZATION_READ,
    module: 'organization',
    nameAr: 'عرض إعدادات المنظمة',
    nameEn: 'Read organization settings',
    isReserved: false,
    forbiddenForMerchants: true,
  },
  {
    code: PERMISSIONS.ORGANIZATION_MANAGE,
    module: 'organization',
    nameAr: 'إدارة إعدادات المنظمة',
    nameEn: 'Manage organization settings',
    isReserved: false,
    forbiddenForMerchants: true,
  },
  {
    code: PERMISSIONS.USERS_READ,
    module: 'users',
    nameAr: 'عرض المستخدمين',
    nameEn: 'Read users',
    isReserved: false,
    forbiddenForMerchants: true,
  },
  {
    code: PERMISSIONS.USERS_CREATE,
    module: 'users',
    nameAr: 'إنشاء حسابات المستخدمين',
    nameEn: 'Create user accounts',
    isReserved: false,
    forbiddenForMerchants: true,
  },
  {
    code: PERMISSIONS.USERS_UPDATE,
    module: 'users',
    nameAr: 'تعديل المستخدمين والأدوار',
    nameEn: 'Update users and role assignments',
    isReserved: false,
    forbiddenForMerchants: true,
  },
  {
    code: PERMISSIONS.ROLES_READ,
    module: 'roles',
    nameAr: 'عرض الأدوار والصلاحيات',
    nameEn: 'Read roles and permissions',
    isReserved: false,
    forbiddenForMerchants: true,
  },
  {
    code: PERMISSIONS.ROLES_MANAGE,
    module: 'roles',
    nameAr: 'إدارة الأدوار والصلاحيات',
    nameEn: 'Manage roles and permissions',
    isReserved: false,
    forbiddenForMerchants: true,
  },
  {
    code: PERMISSIONS.AUDIT_LOGS_READ,
    module: 'audit',
    nameAr: 'عرض سجلات التدقيق',
    nameEn: 'Read audit logs',
    isReserved: false,
    forbiddenForMerchants: true,
  },
  // Phase 2 active permissions (all strictly forbidden for merchant accounts)
  {
    code: PERMISSIONS.BENEFICIARIES_READ,
    module: 'beneficiaries',
    nameAr: 'عرض سجلات المستفيدين والأسر',
    nameEn: 'Read beneficiary and family records',
    isReserved: false,
    forbiddenForMerchants: true,
  },
  {
    code: PERMISSIONS.BENEFICIARIES_WRITE,
    module: 'beneficiaries',
    nameAr: 'تسجيل وتعديل وأرشفة المستفيدين والأسر',
    nameEn: 'Create, update, and archive beneficiary and family records',
    isReserved: false,
    forbiddenForMerchants: true,
  },
  {
    code: PERMISSIONS.BENEFICIARIES_MERGE_REVIEW,
    module: 'beneficiaries',
    nameAr: 'مراجعة التكرارات المحتملة واتخاذ القرار',
    nameEn: 'Review potential duplicate candidates and record decisions',
    isReserved: false,
    forbiddenForMerchants: true,
  },
  {
    code: PERMISSIONS.DISTRIBUTION_READ,
    module: 'distribution',
    nameAr: 'عرض عمليات التوزيع (محجوز للمرحلة 4)',
    nameEn: 'Read distribution operations (reserved Phase 4)',
    isReserved: true,
    forbiddenForMerchants: true,
  },
  {
    code: PERMISSIONS.DISTRIBUTION_REDEEM,
    module: 'distribution',
    nameAr: 'تنفيذ صرف الاستحقاقات (محجوز للمرحلة 4)',
    nameEn: 'Execute entitlement disbursement (reserved Phase 4)',
    isReserved: true,
    forbiddenForMerchants: true,
  },
  {
    code: PERMISSIONS.INVENTORY_READ,
    module: 'inventory',
    nameAr: 'عرض المخزون (محجوز للمرحلة 5)',
    nameEn: 'Read inventory (reserved Phase 5)',
    isReserved: true,
    forbiddenForMerchants: true,
  },
  {
    code: PERMISSIONS.INVENTORY_MANAGE,
    module: 'inventory',
    nameAr: 'إدارة حركات المخزون (محجوز للمرحلة 5)',
    nameEn: 'Manage inventory movements (reserved Phase 5)',
    isReserved: true,
    forbiddenForMerchants: true,
  },
  {
    code: PERMISSIONS.MERCHANT_PORTAL_ACCESS,
    module: 'merchants',
    nameAr: 'الدخول إلى بوابة التاجر المقيدة (محجوز للمرحلة 4)',
    nameEn: 'Access scoped merchant portal (reserved Phase 4)',
    isReserved: true,
    forbiddenForMerchants: false,
  },
  {
    code: PERMISSIONS.MERCHANT_VOUCHERS_REDEEM_SCOPED,
    module: 'merchants',
    nameAr: 'صرف القسائم المخصصة للتاجر فقط (محجوز للمرحلة 4)',
    nameEn: 'Redeem merchant-scoped vouchers only (reserved Phase 4)',
    isReserved: true,
    forbiddenForMerchants: false,
  },
];

export const PERMISSION_MAP: ReadonlyMap<string, PermissionDefinition> = new Map(
  PERMISSION_CATALOG.map((p) => [p.code, p]),
);

export const SYSTEM_ROLE_CODES = {
  SUPER_ADMIN: 'super_admin',
  REGISTRATION_STAFF: 'registration_staff',
  DISTRIBUTION_STAFF: 'distribution_staff',
  WAREHOUSE_STAFF: 'warehouse_staff',
  MERCHANT: 'merchant',
  AUDITOR: 'auditor',
} as const;

export interface SystemRoleBlueprint {
  readonly code: string;
  readonly nameAr: string;
  readonly nameEn: string;
  readonly description: string;
  readonly isMerchantScoped: boolean;
  readonly permissionCodes: readonly PermissionCode[];
}

export const SYSTEM_ROLE_BLUEPRINTS: readonly SystemRoleBlueprint[] = [
  {
    code: SYSTEM_ROLE_CODES.SUPER_ADMIN,
    nameAr: 'مدير النظام الرئيسي',
    nameEn: 'Super Administrator',
    description: 'صلاحيات إدارة النظام الأساسية والأدوار والمستخدمين وسجلات التدقيق.',
    isMerchantScoped: false,
    permissionCodes: [
      PERMISSIONS.ORGANIZATION_READ,
      PERMISSIONS.ORGANIZATION_MANAGE,
      PERMISSIONS.USERS_READ,
      PERMISSIONS.USERS_CREATE,
      PERMISSIONS.USERS_UPDATE,
      PERMISSIONS.ROLES_READ,
      PERMISSIONS.ROLES_MANAGE,
      PERMISSIONS.AUDIT_LOGS_READ,
      PERMISSIONS.BENEFICIARIES_READ,
      PERMISSIONS.BENEFICIARIES_WRITE,
      PERMISSIONS.BENEFICIARIES_MERGE_REVIEW,
    ],
  },
  {
    code: SYSTEM_ROLE_CODES.AUDITOR,
    nameAr: 'مدقق داخلي',
    nameEn: 'Internal Auditor',
    description: 'وصول للقراءة فقط إلى إعدادات المنظمة والمستخدمين والأدوار وسجلات التدقيق.',
    isMerchantScoped: false,
    permissionCodes: [
      PERMISSIONS.ORGANIZATION_READ,
      PERMISSIONS.USERS_READ,
      PERMISSIONS.ROLES_READ,
      PERMISSIONS.AUDIT_LOGS_READ,
      PERMISSIONS.BENEFICIARIES_READ,
    ],
  },
  {
    code: SYSTEM_ROLE_CODES.REGISTRATION_STAFF,
    nameAr: 'موظف تسجيل',
    nameEn: 'Registration Staff',
    description: 'تسجيل المستفيدين والأسر وإدارة العضويات وفحص التكرارات المحتملة.',
    isMerchantScoped: false,
    permissionCodes: [
      PERMISSIONS.ORGANIZATION_READ,
      PERMISSIONS.BENEFICIARIES_READ,
      PERMISSIONS.BENEFICIARIES_WRITE,
    ],
  },
  {
    code: SYSTEM_ROLE_CODES.DISTRIBUTION_STAFF,
    nameAr: 'موظف توزيع',
    nameEn: 'Distribution Staff',
    description: 'دور محجوز لعمليات التوزيع وصرف الاستحقاقات في المرحلة الرابعة.',
    isMerchantScoped: false,
    permissionCodes: [PERMISSIONS.ORGANIZATION_READ],
  },
  {
    code: SYSTEM_ROLE_CODES.WAREHOUSE_STAFF,
    nameAr: 'موظف مستودع',
    nameEn: 'Warehouse Staff',
    description: 'دور محجوز لإدارة المستودعات وحركات المخزون في المرحلة الخامسة.',
    isMerchantScoped: false,
    permissionCodes: [PERMISSIONS.ORGANIZATION_READ],
  },
  {
    code: SYSTEM_ROLE_CODES.MERCHANT,
    nameAr: 'تاجر معتمد',
    nameEn: 'Approved Merchant',
    description: 'حساب مقيد ببوابة التاجر فقط ولا يُمنح أي وصول لسجلات المستفيدين أو الإدارة.',
    isMerchantScoped: true,
    permissionCodes: [],
  },
];

/**
 * Returns any permission codes that violate the hard merchant-isolation invariant.
 */
export function findForbiddenMerchantPermissions(permissionCodes: readonly string[]): string[] {
  return permissionCodes.filter((code) => {
    const def = PERMISSION_MAP.get(code);
    // Deny-by-default: unknown permissions are also rejected for merchant roles.
    if (!def) return true;
    return def.forbiddenForMerchants;
  });
}

export function isMerchantRoleCode(code: string): boolean {
  return code === SYSTEM_ROLE_CODES.MERCHANT;
}
