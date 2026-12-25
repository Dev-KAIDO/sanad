import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  SYSTEM_ROLE_CODES,
  findForbiddenMerchantPermissions,
  isMerchantRoleCode,
  type CreateRoleInput,
  type PermissionDto,
  type RoleDto,
  type UpdateRolePermissionsInput,
} from '@sanad/shared';
import type { AuthenticatedUser, RequestContext } from '../../common/types/auth.types.js';
import { AuditService } from '../audit/audit.service.js';
import { PrismaService } from '../database/prisma.service.js';

@Injectable()
export class RolesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async listRoles(): Promise<RoleDto[]> {
    const roles = await this.prisma.role.findMany({
      orderBy: [{ isSystem: 'desc' }, { code: 'asc' }],
      select: {
        id: true,
        code: true,
        nameAr: true,
        nameEn: true,
        description: true,
        isSystem: true,
        createdAt: true,
        updatedAt: true,
        rolePermissions: {
          select: {
            permission: { select: { code: true } },
          },
        },
        _count: {
          select: { userRoles: true },
        },
      },
    });

    return roles.map((role) => ({
      id: role.id,
      code: role.code,
      nameAr: role.nameAr,
      nameEn: role.nameEn,
      description: role.description,
      isSystem: role.isSystem,
      userCount: role._count.userRoles,
      permissions: role.rolePermissions.map((rp) => rp.permission.code).sort(),
      createdAt: role.createdAt.toISOString(),
      updatedAt: role.updatedAt.toISOString(),
    }));
  }

  async listPermissions(): Promise<PermissionDto[]> {
    const perms = await this.prisma.permission.findMany({
      orderBy: [{ isReserved: 'asc' }, { module: 'asc' }, { code: 'asc' }],
      select: {
        id: true,
        code: true,
        module: true,
        nameAr: true,
        nameEn: true,
        isReserved: true,
        forbiddenForMerchants: true,
      },
    });
    return perms;
  }

  async createRole(
    input: CreateRoleInput,
    actor: AuthenticatedUser,
    ctx: RequestContext,
  ): Promise<RoleDto> {
    const existing = await this.prisma.role.findUnique({
      where: { code: input.code },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException('يوجد دور مسجل مسبقًا بهذا الرمز.');
    }

    const uniqueCodes = [...new Set(input.permissionCodes)];
    const permissions =
      uniqueCodes.length > 0
        ? await this.prisma.permission.findMany({
            where: { code: { in: uniqueCodes } },
            select: { id: true, code: true },
          })
        : [];

    if (permissions.length !== uniqueCodes.length) {
      throw new BadRequestException('تتضمن القائمة صلاحيات غير معروفة.');
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const role = await tx.role.create({
        data: {
          code: input.code,
          nameAr: input.nameAr,
          nameEn: input.nameEn,
          description: input.description ?? null,
          isSystem: false,
          rolePermissions: {
            create: permissions.map((p) => ({ permissionId: p.id })),
          },
        },
        select: {
          id: true,
          code: true,
          nameAr: true,
          nameEn: true,
          description: true,
          isSystem: true,
          createdAt: true,
          updatedAt: true,
          rolePermissions: { select: { permission: { select: { code: true } } } },
          _count: { select: { userRoles: true } },
        },
      });

      await this.auditService.log(
        {
          actorUserId: actor.id,
          action: 'role.created',
          entityType: 'role',
          entityId: role.id,
          requestId: ctx.requestId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { code: role.code, permissions: uniqueCodes },
        },
        tx,
      );

      return role;
    });

    return {
      id: created.id,
      code: created.code,
      nameAr: created.nameAr,
      nameEn: created.nameEn,
      description: created.description,
      isSystem: created.isSystem,
      userCount: created._count.userRoles,
      permissions: created.rolePermissions.map((rp) => rp.permission.code).sort(),
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
    };
  }

  async updateRolePermissions(
    roleId: string,
    input: UpdateRolePermissionsInput,
    actor: AuthenticatedUser,
    ctx: RequestContext,
  ): Promise<RoleDto> {
    const role = await this.prisma.role.findUnique({
      where: { id: roleId },
      select: { id: true, code: true },
    });
    if (!role) {
      throw new NotFoundException('الدور غير موجود.');
    }

    const uniqueCodes = [...new Set(input.permissionCodes)];

    // Hard security invariant: merchant role can NEVER receive restricted permissions.
    if (isMerchantRoleCode(role.code)) {
      const forbidden = findForbiddenMerchantPermissions(uniqueCodes);
      if (forbidden.length > 0) {
        throw new BadRequestException(`يُحظر منح دور التاجر هذه الصلاحيات: ${forbidden.join(', ')}`);
      }
    }

    // Prevent accidental super_admin lockout of roles/users management.
    if (
      role.code === SYSTEM_ROLE_CODES.SUPER_ADMIN &&
      (!uniqueCodes.includes('roles:manage') || !uniqueCodes.includes('users:update'))
    ) {
      throw new BadRequestException(
        'لا يمكن إزالة صلاحيات إدارة الأدوار والمستخدمين من دور مدير النظام الرئيسي.',
      );
    }

    const permissions =
      uniqueCodes.length > 0
        ? await this.prisma.permission.findMany({
            where: { code: { in: uniqueCodes } },
            select: { id: true, code: true },
          })
        : [];

    if (permissions.length !== uniqueCodes.length) {
      throw new BadRequestException('تتضمن القائمة صلاحيات غير معروفة.');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.rolePermission.deleteMany({ where: { roleId } });
      if (permissions.length > 0) {
        await tx.rolePermission.createMany({
          data: permissions.map((p) => ({ roleId, permissionId: p.id })),
        });
      }

      const affectedUsers = await tx.userRole.findMany({
        where: { roleId },
        select: { userId: true },
      });
      const affectedUserIds = affectedUsers.map((u) => u.userId);
      const now = new Date();

      if (affectedUserIds.length > 0) {
        await tx.user.updateMany({
          where: { id: { in: affectedUserIds } },
          data: { sessionVersion: { increment: 1 } },
        });
        await tx.userSession.updateMany({
          where: { userId: { in: affectedUserIds }, revokedAt: null },
          data: { revokedAt: now, revokedReason: 'role_permissions_changed' },
        });
      }

      const nextRole = await tx.role.findUniqueOrThrow({
        where: { id: roleId },
        select: {
          id: true,
          code: true,
          nameAr: true,
          nameEn: true,
          description: true,
          isSystem: true,
          createdAt: true,
          updatedAt: true,
          rolePermissions: { select: { permission: { select: { code: true } } } },
          _count: { select: { userRoles: true } },
        },
      });

      await this.auditService.log(
        {
          actorUserId: actor.id,
          action: 'role.permissions_updated',
          entityType: 'role',
          entityId: roleId,
          requestId: ctx.requestId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: {
            roleCode: role.code,
            permissions: uniqueCodes.sort(),
            revokedUsersCount: affectedUserIds.length,
          },
        },
        tx,
      );

      return nextRole;
    });

    return {
      id: updated.id,
      code: updated.code,
      nameAr: updated.nameAr,
      nameEn: updated.nameEn,
      description: updated.description,
      isSystem: updated.isSystem,
      userCount: updated._count.userRoles,
      permissions: updated.rolePermissions.map((rp) => rp.permission.code).sort(),
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };
  }
}
