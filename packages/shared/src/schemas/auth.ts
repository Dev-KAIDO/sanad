import { z } from 'zod';
import { ACCOUNT_TYPES, SUPPORTED_LOCALES } from '../constants.js';
import { CursorPaginationQuerySchema, OffsetPaginationQuerySchema, UuidSchema } from './common.js';

export const LoginSchema = z.strictObject({
  email: z.email('البريد الإلكتروني غير صالح').trim().toLowerCase().max(254),
  password: z.string().min(1, 'كلمة المرور مطلوبة').max(128),
});
export type LoginInput = z.infer<typeof LoginSchema>;

export const PasswordPolicySchema = z
  .string()
  .min(12, 'يجب ألا تقل كلمة المرور عن 12 حرفًا')
  .max(128, 'كلمة المرور طويلة جدًا')
  .refine((v) => /[a-z]/.test(v), 'يجب أن تحتوي كلمة المرور على حرف صغير واحد على الأقل')
  .refine((v) => /[A-Z]/.test(v), 'يجب أن تحتوي كلمة المرور على حرف كبير واحد على الأقل')
  .refine((v) => /\d/.test(v), 'يجب أن تحتوي كلمة المرور على رقم واحد على الأقل');

export const CreateUserSchema = z.strictObject({
  email: z.email('البريد الإلكتروني غير صالح').trim().toLowerCase().max(254),
  fullName: z.string().trim().min(2, 'الاسم الكامل مطلوب').max(160),
  password: PasswordPolicySchema,
  accountType: z.enum(ACCOUNT_TYPES).default('STAFF'),
  roleIds: z.array(UuidSchema).min(1, 'يجب تحديد دور واحد على الأقل').max(10),
  mustChangePassword: z.boolean().default(true),
});
export type CreateUserInput = z.infer<typeof CreateUserSchema>;

export const UpdateUserSchema = z
  .strictObject({
    fullName: z.string().trim().min(2).max(160).optional(),
    isActive: z.boolean().optional(),
    roleIds: z.array(UuidSchema).min(1).max(10).optional(),
  })
  .refine((val) => Object.keys(val).length > 0, {
    message: 'يجب إرسال حقل واحد على الأقل للتحديث',
  });
export type UpdateUserInput = z.infer<typeof UpdateUserSchema>;

export const ChangePasswordSchema = z
  .strictObject({
    currentPassword: z.string().min(1, 'كلمة المرور الحالية مطلوبة').max(128),
    newPassword: PasswordPolicySchema,
  })
  .refine((val) => val.currentPassword !== val.newPassword, {
    path: ['newPassword'],
    message: 'يجب أن تختلف كلمة المرور الجديدة عن كلمة المرور الحالية',
  });
export type ChangePasswordInput = z.infer<typeof ChangePasswordSchema>;

export const AdminResetPasswordSchema = z.strictObject({
  newPassword: PasswordPolicySchema,
  mustChangePassword: z.boolean().default(true),
});
export type AdminResetPasswordInput = z.infer<typeof AdminResetPasswordSchema>;

export const ListUsersQuerySchema = OffsetPaginationQuerySchema.extend({
  search: z.string().trim().max(120).optional(),
  accountType: z.enum(ACCOUNT_TYPES).optional(),
  isActive: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});
export type ListUsersQuery = z.infer<typeof ListUsersQuerySchema>;

export const ListUsersCursorQuerySchema = CursorPaginationQuerySchema.extend({
  search: z.string().trim().max(120).optional(),
  accountType: z.enum(ACCOUNT_TYPES).optional(),
  isActive: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});
export type ListUsersCursorQuery = z.infer<typeof ListUsersCursorQuerySchema>;

export const CreateRoleSchema = z.strictObject({
  code: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z][a-z0-9_]{2,49}$/, 'رمز الدور يجب أن يتكون من أحرف إنجليزية صغيرة وأرقام و_'),
  nameAr: z.string().trim().min(2).max(100),
  nameEn: z.string().trim().min(2).max(100),
  description: z.string().trim().max(300).optional(),
  permissionCodes: z.array(z.string().min(3).max(80)).max(50).default([]),
});
export type CreateRoleInput = z.infer<typeof CreateRoleSchema>;

export const UpdateRolePermissionsSchema = z.strictObject({
  permissionCodes: z.array(z.string().min(3).max(80)).max(50),
});
export type UpdateRolePermissionsInput = z.infer<typeof UpdateRolePermissionsSchema>;

export const UpdateOrganizationSchema = z
  .strictObject({
    nameAr: z.string().trim().min(2).max(160).optional(),
    nameEn: z.string().trim().min(2).max(160).optional(),
    defaultLocale: z.enum(SUPPORTED_LOCALES).optional(),
    timezone: z.string().trim().min(2).max(64).optional(),
  })
  .refine((val) => Object.keys(val).length > 0, {
    message: 'يجب إرسال حقل واحد على الأقل للتحديث',
  });
export type UpdateOrganizationInput = z.infer<typeof UpdateOrganizationSchema>;

export const ListAuditLogsQuerySchema = OffsetPaginationQuerySchema.extend({
  action: z.string().trim().max(120).optional(),
  entityType: z.string().trim().max(80).optional(),
  actorUserId: UuidSchema.optional(),
});
export type ListAuditLogsQuery = z.infer<typeof ListAuditLogsQuerySchema>;

export const ListAuditLogsCursorQuerySchema = CursorPaginationQuerySchema.extend({
  action: z.string().trim().max(120).optional(),
  entityType: z.string().trim().max(80).optional(),
  actorUserId: UuidSchema.optional(),
});
export type ListAuditLogsCursorQuery = z.infer<typeof ListAuditLogsCursorQuerySchema>;

export interface AuthUserDto {
  id: string;
  email: string;
  fullName: string;
  accountType: (typeof ACCOUNT_TYPES)[number];
  isActive: boolean;
  mustChangePassword: boolean;
  roles: { id: string; code: string; nameAr: string; nameEn: string }[];
  permissions: string[];
}

export interface AuthSessionResponse {
  accessToken: string;
  expiresInSeconds: number;
  user: AuthUserDto;
}

export interface OrganizationDto {
  singletonKey: number;
  nameAr: string;
  nameEn: string;
  defaultLocale: (typeof SUPPORTED_LOCALES)[number];
  timezone: string;
  updatedAt: string;
}

export interface UserSummaryDto {
  id: string;
  email: string;
  fullName: string;
  accountType: (typeof ACCOUNT_TYPES)[number];
  isActive: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  roles: { id: string; code: string; nameAr: string; nameEn: string }[];
}

export interface PermissionDto {
  id: string;
  code: string;
  module: string;
  nameAr: string;
  nameEn: string;
  isReserved: boolean;
  forbiddenForMerchants: boolean;
}

export interface RoleDto {
  id: string;
  code: string;
  nameAr: string;
  nameEn: string;
  description: string | null;
  isSystem: boolean;
  userCount: number;
  permissions: string[];
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogDto {
  id: string;
  actorUserId: string | null;
  actorEmail: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface ArabicTrgmHealthDto {
  status: 'ok' | 'unsupported' | 'unavailable';
  pgTrgmInstalled: boolean;
  trigramCount: number;
  similarity: number;
  datcollate: string | null;
  datctype: string | null;
  datlocprovider: string | null;
  datlocale: string | null;
  diagnostic: string | null;
}

export interface HealthResponseDto {
  status: 'ok' | 'degraded';
  service: string;
  version: string;
  timestamp: string;
  database: 'connected' | 'unreachable';
  arabicSearch?: ArabicTrgmHealthDto;
}
