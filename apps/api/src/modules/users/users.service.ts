import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  isMerchantRoleCode,
  type AdminResetPasswordInput,
  type CreateUserInput,
  type CursorPaginatedResponse,
  type ListUsersCursorQuery,
  type ListUsersQuery,
  type PaginatedResponse,
  type UpdateUserInput,
  type UserSummaryDto,
} from '@sanad/shared';
import type { Prisma } from '../../generated/prisma/client.js';
import type { AuthenticatedUser, RequestContext } from '../../common/types/auth.types.js';
import {
  buildPaginationMeta,
  decodeKeysetCursor,
  encodeKeysetCursor,
  getOffsetSkipTake,
} from '../../common/utils/pagination.util.js';
import { AuditService } from '../audit/audit.service.js';
import { PasswordService } from '../auth/password.service.js';
import { PrismaService } from '../database/prisma.service.js';

const USER_SUMMARY_SELECT = {
  id: true,
  email: true,
  fullName: true,
  accountType: true,
  isActive: true,
  mustChangePassword: true,
  lastLoginAt: true,
  createdAt: true,
  userRoles: {
    select: {
      role: {
        select: {
          id: true,
          code: true,
          nameAr: true,
          nameEn: true,
        },
      },
    },
  },
} satisfies Prisma.UserSelect;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordService: PasswordService,
    private readonly auditService: AuditService,
  ) {}

  async list(query: ListUsersQuery): Promise<PaginatedResponse<UserSummaryDto>> {
    const where: Prisma.UserWhereInput = { deletedAt: null };
    if (query.accountType) {
      where.accountType = query.accountType;
    }
    if (query.isActive !== undefined) {
      where.isActive = query.isActive;
    }
    if (query.search) {
      where.OR = [
        { email: { contains: query.search, mode: 'insensitive' } },
        { fullName: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const { skip, take } = getOffsetSkipTake(query.page, query.limit);

    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip,
        take,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: USER_SUMMARY_SELECT,
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      data: rows.map(mapUserSummary),
      meta: buildPaginationMeta(query.page, query.limit, total),
    };
  }

  /**
   * Keyset (cursor) pagination using idx_users_created_id_desc with zero COUNT(*).
   */
  async listCursor(query: ListUsersCursorQuery): Promise<CursorPaginatedResponse<UserSummaryDto>> {
    const andFilters: Prisma.UserWhereInput[] = [{ deletedAt: null }];
    if (query.accountType) {
      andFilters.push({ accountType: query.accountType });
    }
    if (query.isActive !== undefined) {
      andFilters.push({ isActive: query.isActive });
    }
    if (query.search) {
      andFilters.push({
        OR: [
          { email: { contains: query.search, mode: 'insensitive' } },
          { fullName: { contains: query.search, mode: 'insensitive' } },
        ],
      });
    }
    if (query.cursor) {
      const decoded = decodeKeysetCursor(query.cursor);
      andFilters.push({
        OR: [
          { createdAt: { lt: decoded.createdAt } },
          { createdAt: decoded.createdAt, id: { lt: decoded.id } },
        ],
      });
    }

    const rows = await this.prisma.user.findMany({
      where: { AND: andFilters },
      take: query.limit + 1,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: USER_SUMMARY_SELECT,
    });

    const hasMore = rows.length > query.limit;
    const pageRows = hasMore ? rows.slice(0, query.limit) : rows;
    const last = pageRows[pageRows.length - 1];

    return {
      data: pageRows.map(mapUserSummary),
      meta: {
        limit: query.limit,
        hasMore,
        nextCursor: hasMore && last ? encodeKeysetCursor(last.createdAt, last.id) : null,
      },
    };
  }

  async findById(id: string): Promise<UserSummaryDto> {
    const user = await this.prisma.user.findFirst({
      where: { id, deletedAt: null },
      select: USER_SUMMARY_SELECT,
    });
    if (!user) {
      throw new NotFoundException('المستخدم غير موجود.');
    }
    return mapUserSummary(user);
  }

  async create(
    input: CreateUserInput,
    actor: AuthenticatedUser,
    ctx: RequestContext,
  ): Promise<UserSummaryDto> {
    const email = input.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException('يوجد حساب مسجل مسبقًا بهذا البريد الإلكتروني.');
    }

    const roles = await this.prisma.role.findMany({
      where: { id: { in: input.roleIds } },
      select: { id: true, code: true },
    });
    if (roles.length !== new Set(input.roleIds).size) {
      throw new BadRequestException('أحد الأدوار المحددة غير موجود.');
    }

    assertAccountTypeRoleCompatibility(
      input.accountType,
      roles.map((r) => r.code),
    );

    const passwordHash = await this.passwordService.hashPassword(input.password);

    const created = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email,
          fullName: input.fullName,
          passwordHash,
          accountType: input.accountType,
          mustChangePassword: input.mustChangePassword,
          isActive: true,
          userRoles: {
            create: roles.map((role) => ({
              roleId: role.id,
              assignedById: actor.id,
            })),
          },
        },
        select: USER_SUMMARY_SELECT,
      });

      await this.auditService.log(
        {
          actorUserId: actor.id,
          action: 'user.created',
          entityType: 'user',
          entityId: user.id,
          requestId: ctx.requestId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: {
            email: user.email,
            accountType: user.accountType,
            roleCodes: roles.map((r) => r.code),
          },
        },
        tx,
      );

      return user;
    });

    return mapUserSummary(created);
  }

  async update(
    id: string,
    input: UpdateUserInput,
    actor: AuthenticatedUser,
    ctx: RequestContext,
  ): Promise<UserSummaryDto> {
    const existing = await this.prisma.user.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, accountType: true, isActive: true },
    });
    if (!existing) {
      throw new NotFoundException('المستخدم غير موجود.');
    }

    if (id === actor.id && input.isActive === false) {
      throw new BadRequestException('لا يمكنك تعطيل حسابك الحالي.');
    }

    let nextRoles: { id: string; code: string }[] | undefined;
    if (input.roleIds) {
      const roles = await this.prisma.role.findMany({
        where: { id: { in: input.roleIds } },
        select: { id: true, code: true },
      });
      if (roles.length !== new Set(input.roleIds).size) {
        throw new BadRequestException('أحد الأدوار المحددة غير موجود.');
      }
      assertAccountTypeRoleCompatibility(
        existing.accountType,
        roles.map((r) => r.code),
      );
      nextRoles = roles;
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (nextRoles) {
        await tx.userRole.deleteMany({ where: { userId: id } });
        await tx.userRole.createMany({
          data: nextRoles.map((role) => ({
            userId: id,
            roleId: role.id,
            assignedById: actor.id,
          })),
        });
      }

      const shouldRevokeSessions = input.isActive === false || nextRoles !== undefined;
      const now = new Date();

      const user = await tx.user.update({
        where: { id },
        data: {
          ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          ...(shouldRevokeSessions ? { sessionVersion: { increment: 1 } } : {}),
        },
        select: USER_SUMMARY_SELECT,
      });

      if (shouldRevokeSessions) {
        await tx.userSession.updateMany({
          where: { userId: id, revokedAt: null },
          data: {
            revokedAt: now,
            revokedReason: input.isActive === false ? 'account_deactivated' : 'roles_changed',
          },
        });
      }

      await this.auditService.log(
        {
          actorUserId: actor.id,
          action:
            input.isActive !== undefined && input.isActive !== existing.isActive
              ? 'user.status_changed'
              : nextRoles
                ? 'user.roles_updated'
                : 'user.updated',
          entityType: 'user',
          entityId: id,
          requestId: ctx.requestId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: {
            fullName: input.fullName,
            isActive: input.isActive,
            roleCodes: nextRoles?.map((r) => r.code),
            sessionsRevoked: shouldRevokeSessions,
          },
        },
        tx,
      );

      return user;
    });

    return mapUserSummary(updated);
  }

  async resetPassword(
    id: string,
    input: AdminResetPasswordInput,
    actor: AuthenticatedUser,
    ctx: RequestContext,
  ): Promise<void> {
    const existing = await this.prisma.user.findFirst({
      where: { id, deletedAt: null },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException('المستخدم غير موجود.');
    }

    const passwordHash = await this.passwordService.hashPassword(input.newPassword);
    const now = new Date();

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        data: {
          passwordHash,
          mustChangePassword: input.mustChangePassword,
          passwordChangedAt: now,
          failedLoginCount: 0,
          lockedUntil: null,
          sessionVersion: { increment: 1 },
        },
      });
      await tx.userSession.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: now, revokedReason: 'password_reset' },
      });
      await this.auditService.log(
        {
          actorUserId: actor.id,
          action: 'user.password_reset',
          entityType: 'user',
          entityId: id,
          requestId: ctx.requestId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { mustChangePassword: input.mustChangePassword, sessionsRevoked: true },
        },
        tx,
      );
    });
  }
}

function assertAccountTypeRoleCompatibility(accountType: string, roleCodes: string[]): void {
  if (accountType === 'MERCHANT') {
    const invalid = roleCodes.filter((code) => !isMerchantRoleCode(code));
    if (invalid.length > 0) {
      throw new BadRequestException(
        `لا يُسمح بربط حساب التاجر بأدوار إدارية أو داخلية: ${invalid.join(', ')}`,
      );
    }
  }
}

function mapUserSummary(row: {
  id: string;
  email: string;
  fullName: string;
  accountType: 'STAFF' | 'MERCHANT' | 'SYSTEM';
  isActive: boolean;
  mustChangePassword: boolean;
  lastLoginAt: Date | null;
  createdAt: Date;
  userRoles: { role: { id: string; code: string; nameAr: string; nameEn: string } }[];
}): UserSummaryDto {
  return {
    id: row.id,
    email: row.email,
    fullName: row.fullName,
    accountType: row.accountType,
    isActive: row.isActive,
    mustChangePassword: row.mustChangePassword,
    lastLoginAt: row.lastLoginAt ? row.lastLoginAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    roles: row.userRoles.map((ur) => ur.role),
  };
}
