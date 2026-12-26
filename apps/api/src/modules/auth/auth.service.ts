import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  findForbiddenMerchantPermissions,
  type AuthSessionResponse,
  type AuthUserDto,
  type ChangePasswordInput,
  type LoginInput,
} from '@sanad/shared';
import crypto from 'node:crypto';
import type { RequestContext } from '../../common/types/auth.types.js';
import { AuditService } from '../audit/audit.service.js';
import { APP_ENV_TOKEN, type AppEnv } from '../config/config.tokens.js';
import { PrismaService } from '../database/prisma.service.js';
import { PasswordService } from './password.service.js';

export interface LoginResult {
  session: AuthSessionResponse;
  refreshToken: string;
  refreshExpiresAt: Date;
}

interface AtomicFailureRow {
  failedAttempts: number;
  lockedUntil: Date | null;
}

interface AtomicLoginSuccessRow {
  id: string;
  sessionVersion: number;
}

const USER_AUTH_SELECT = {
  id: true,
  email: true,
  passwordHash: true,
  fullName: true,
  accountType: true,
  isActive: true,
  mustChangePassword: true,
  sessionVersion: true,
  failedLoginCount: true,
  lockedUntil: true,
  deletedAt: true,
  userRoles: {
    select: {
      role: {
        select: {
          id: true,
          code: true,
          nameAr: true,
          nameEn: true,
          rolePermissions: {
            select: {
              permission: {
                select: { code: true },
              },
            },
          },
        },
      },
    },
  },
} as const;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly passwordService: PasswordService,
    private readonly auditService: AuditService,
    @Inject(APP_ENV_TOKEN) private readonly env: AppEnv,
  ) {}

  async login(input: LoginInput, ctx: RequestContext): Promise<LoginResult> {
    const email = input.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: USER_AUTH_SELECT,
    });

    if (!user || user.deletedAt !== null || !user.isActive) {
      await this.passwordService.burnDummyVerify(input.password);
      await this.auditService.log({
        actorUserId: user?.id ?? null,
        action: 'auth.login_failed',
        entityType: 'auth',
        entityId: user?.id ?? null,
        requestId: ctx.requestId,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
        metadata: { reason: user ? 'account_inactive_or_deleted' : 'unknown_account' },
      });
      throw new UnauthorizedException('البريد الإلكتروني أو كلمة المرور غير صحيحة.');
    }

    const now = new Date();
    if (user.lockedUntil && user.lockedUntil > now) {
      await this.auditService.log({
        actorUserId: user.id,
        action: 'auth.login_blocked_locked',
        entityType: 'user',
        entityId: user.id,
        requestId: ctx.requestId,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
        metadata: { lockedUntil: user.lockedUntil.toISOString() },
      });
      throw new UnauthorizedException('تم قفل الحساب مؤقتًا بسبب تكرار المحاولات الفاشلة.');
    }

    const passwordValid = await this.passwordService.verifyPassword(
      user.passwordHash,
      input.password,
    );

    if (!passwordValid) {
      await this.recordFailedLoginAtomically(user.id, now, ctx);
      throw new UnauthorizedException('البريد الإلكتروني أو كلمة المرور غير صحيحة.');
    }

    const refreshToken = this.passwordService.generateOpaqueToken();
    const refreshTokenHash = this.passwordService.hashToken(refreshToken);
    const refreshExpiresAt = new Date(
      now.getTime() + this.env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60_000,
    );
    const tokenFamilyId = crypto.randomUUID();

    // Conditional atomic login update prevents racing past a concurrent lockout or deactivation.
    const sessionVersion = await this.prisma.$transaction(async (tx) => {
      const updatedRows = await tx.$queryRaw<AtomicLoginSuccessRow[]>`
        UPDATE "users"
        SET
          "failed_login_count" = 0,
          "locked_until" = NULL,
          "last_login_at" = ${now}::timestamptz,
          "updated_at" = ${now}::timestamptz
        WHERE "id" = ${user.id}::uuid
          AND "is_active" = true
          AND "deleted_at" IS NULL
          AND ("locked_until" IS NULL OR "locked_until" <= ${now}::timestamptz)
        RETURNING "id", "session_version" AS "sessionVersion"
      `;

      const row = updatedRows[0];
      if (!row) {
        await this.auditService.log(
          {
            actorUserId: user.id,
            action: 'auth.login_blocked_locked',
            entityType: 'user',
            entityId: user.id,
            requestId: ctx.requestId,
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
            metadata: { reason: 'concurrent_lock_or_deactivation' },
          },
          tx,
        );
        return null;
      }

      await tx.userSession.create({
        data: {
          userId: user.id,
          tokenFamilyId,
          refreshTokenHash,
          expiresAt: refreshExpiresAt,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
        },
      });
      await this.auditService.log(
        {
          actorUserId: user.id,
          action: 'auth.login_succeeded',
          entityType: 'user',
          entityId: user.id,
          requestId: ctx.requestId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
        },
        tx,
      );

      return row.sessionVersion;
    });

    if (sessionVersion === null) {
      throw new UnauthorizedException('تم قفل الحساب مؤقتًا أو تعطيله، يُرجى المحاولة لاحقًا.');
    }

    const userDto = this.toAuthUserDto(user);
    const accessToken = await this.signAccessToken(userDto, sessionVersion);

    return {
      session: {
        accessToken,
        expiresInSeconds: this.env.JWT_ACCESS_TTL_SECONDS,
        user: userDto,
      },
      refreshToken,
      refreshExpiresAt,
    };
  }

  /**
   * Single atomic row-level UPDATE eliminates lost updates when multiple invalid
   * login attempts run concurrently against the same account.
   */
  private async recordFailedLoginAtomically(
    userId: string,
    now: Date,
    ctx: RequestContext,
  ): Promise<void> {
    const lockUntilCandidate = new Date(now.getTime() + this.env.AUTH_LOCKOUT_MINUTES * 60_000);
    const maxAttempts = this.env.AUTH_MAX_FAILED_LOGINS;

    await this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<AtomicFailureRow[]>`
        UPDATE "users"
        SET
          "failed_login_count" = CASE
            WHEN (CASE WHEN "locked_until" IS NOT NULL AND "locked_until" <= ${now}::timestamptz THEN 0 ELSE "failed_login_count" END) + 1 >= ${maxAttempts}::int THEN 0
            ELSE (CASE WHEN "locked_until" IS NOT NULL AND "locked_until" <= ${now}::timestamptz THEN 0 ELSE "failed_login_count" END) + 1
          END,
          "locked_until" = CASE
            WHEN (CASE WHEN "locked_until" IS NOT NULL AND "locked_until" <= ${now}::timestamptz THEN 0 ELSE "failed_login_count" END) + 1 >= ${maxAttempts}::int THEN ${lockUntilCandidate}::timestamptz
            ELSE NULL
          END,
          "updated_at" = ${now}::timestamptz
        WHERE "id" = ${userId}::uuid
          AND ("locked_until" IS NULL OR "locked_until" <= ${now}::timestamptz)
        RETURNING
          CASE
            WHEN "locked_until" IS NOT NULL THEN ${maxAttempts}::int
            ELSE "failed_login_count"
          END AS "failedAttempts",
          "locked_until" AS "lockedUntil"
      `;

      const row = rows[0];
      if (!row) {
        await this.auditService.log(
          {
            actorUserId: userId,
            action: 'auth.login_blocked_locked',
            entityType: 'user',
            entityId: userId,
            requestId: ctx.requestId,
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
            metadata: { reason: 'already_locked' },
          },
          tx,
        );
        return;
      }

      const locked = row.lockedUntil !== null;
      await this.auditService.log(
        {
          actorUserId: userId,
          action: locked ? 'auth.account_locked' : 'auth.login_failed',
          entityType: 'user',
          entityId: userId,
          requestId: ctx.requestId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: {
            failedAttempts: Number(row.failedAttempts),
            ...(locked && row.lockedUntil ? { lockedUntil: row.lockedUntil.toISOString() } : {}),
          },
        },
        tx,
      );
    });
  }

  async refresh(rawRefreshToken: string | undefined, ctx: RequestContext): Promise<LoginResult> {
    if (!rawRefreshToken) {
      throw new UnauthorizedException('جلسة التحديث مفقودة.');
    }

    const tokenHash = this.passwordService.hashToken(rawRefreshToken);
    const existing = await this.prisma.userSession.findUnique({
      where: { refreshTokenHash: tokenHash },
      select: {
        id: true,
        userId: true,
        tokenFamilyId: true,
        expiresAt: true,
        revokedAt: true,
        user: {
          select: {
            id: true,
            email: true,
            fullName: true,
            accountType: true,
            isActive: true,
            mustChangePassword: true,
            sessionVersion: true,
            deletedAt: true,
            userRoles: {
              select: {
                role: {
                  select: {
                    id: true,
                    code: true,
                    nameAr: true,
                    nameEn: true,
                    rolePermissions: {
                      select: {
                        permission: { select: { code: true } },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!existing) {
      throw new UnauthorizedException('رمز التحديث غير صالح.');
    }

    const now = new Date();

    // Reuse detection: revoked token presented again revokes the entire token family.
    if (existing.revokedAt !== null) {
      await this.prisma.$transaction(async (tx) => {
        await tx.userSession.updateMany({
          where: { tokenFamilyId: existing.tokenFamilyId, revokedAt: null },
          data: { revokedAt: now, revokedReason: 'reuse_detected' },
        });
        await this.auditService.log(
          {
            actorUserId: existing.userId,
            action: 'auth.refresh_token_reuse_detected',
            entityType: 'user_session',
            entityId: existing.id,
            requestId: ctx.requestId,
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
            metadata: { tokenFamilyId: existing.tokenFamilyId },
          },
          tx,
        );
      });
      throw new UnauthorizedException('تم اكتشاف إعادة استخدام غير مصرح بها لرمز الجلسة.');
    }

    if (existing.expiresAt <= now || !existing.user.isActive || existing.user.deletedAt !== null) {
      await this.prisma.userSession.update({
        where: { id: existing.id },
        data: { revokedAt: now, revokedReason: 'expired_or_inactive' },
      });
      throw new UnauthorizedException('انتهت صلاحية الجلسة، يُرجى تسجيل الدخول مجددًا.');
    }

    const nextRefreshToken = this.passwordService.generateOpaqueToken();
    const nextRefreshTokenHash = this.passwordService.hashToken(nextRefreshToken);
    const nextExpiresAt = new Date(
      now.getTime() + this.env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60_000,
    );

    await this.prisma.$transaction(async (tx) => {
      const nextSession = await tx.userSession.create({
        data: {
          userId: existing.userId,
          tokenFamilyId: existing.tokenFamilyId,
          refreshTokenHash: nextRefreshTokenHash,
          expiresAt: nextExpiresAt,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
        },
        select: { id: true },
      });

      const updated = await tx.userSession.updateMany({
        where: { id: existing.id, revokedAt: null },
        data: {
          revokedAt: now,
          revokedReason: 'rotated',
          replacedBySessionId: nextSession.id,
        },
      });

      if (updated.count === 0) {
        throw new UnauthorizedException('تم استهلاك رمز التحديث مسبقًا.');
      }
    });

    const userDto = this.toAuthUserDto(existing.user);
    const accessToken = await this.signAccessToken(userDto, existing.user.sessionVersion);

    return {
      session: {
        accessToken,
        expiresInSeconds: this.env.JWT_ACCESS_TTL_SECONDS,
        user: userDto,
      },
      refreshToken: nextRefreshToken,
      refreshExpiresAt: nextExpiresAt,
    };
  }

  async changePassword(
    userId: string,
    input: ChangePasswordInput,
    ctx: RequestContext,
  ): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, passwordHash: true, isActive: true, deletedAt: true },
    });
    if (!user || !user.isActive || user.deletedAt !== null) {
      throw new UnauthorizedException('الحساب غير متاح.');
    }

    const currentValid = await this.passwordService.verifyPassword(
      user.passwordHash,
      input.currentPassword,
    );
    if (!currentValid) {
      throw new UnauthorizedException('كلمة المرور الحالية غير صحيحة.');
    }

    const nextHash = await this.passwordService.hashPassword(input.newPassword);
    const now = new Date();

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          passwordHash: nextHash,
          mustChangePassword: false,
          passwordChangedAt: now,
          sessionVersion: { increment: 1 },
        },
      });
      await tx.userSession.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: now, revokedReason: 'password_changed' },
      });
      await this.auditService.log(
        {
          actorUserId: userId,
          action: 'auth.password_changed',
          entityType: 'user',
          entityId: userId,
          requestId: ctx.requestId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
        },
        tx,
      );
    });
  }

  async logout(rawRefreshToken: string | undefined, ctx: RequestContext): Promise<void> {
    if (!rawRefreshToken) return;
    const tokenHash = this.passwordService.hashToken(rawRefreshToken);
    const existing = await this.prisma.userSession.findUnique({
      where: { refreshTokenHash: tokenHash },
      select: { id: true, userId: true, tokenFamilyId: true },
    });
    if (!existing) return;

    await this.prisma.$transaction(async (tx) => {
      await tx.userSession.updateMany({
        where: { tokenFamilyId: existing.tokenFamilyId, revokedAt: null },
        data: { revokedAt: new Date(), revokedReason: 'logout' },
      });
      await this.auditService.log(
        {
          actorUserId: existing.userId,
          action: 'auth.logout',
          entityType: 'user_session',
          entityId: existing.id,
          requestId: ctx.requestId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
        },
        tx,
      );
    });
  }

  async getMe(userId: string): Promise<AuthUserDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        fullName: true,
        accountType: true,
        isActive: true,
        mustChangePassword: true,
        deletedAt: true,
        userRoles: {
          select: {
            role: {
              select: {
                id: true,
                code: true,
                nameAr: true,
                nameEn: true,
                rolePermissions: {
                  select: { permission: { select: { code: true } } },
                },
              },
            },
          },
        },
      },
    });
    if (!user || !user.isActive || user.deletedAt !== null) {
      throw new UnauthorizedException('الحساب غير متاح.');
    }
    return this.toAuthUserDto(user);
  }

  private signAccessToken(user: AuthUserDto, sessionVersion: number): Promise<string> {
    return this.jwtService.signAsync({
      sub: user.id,
      email: user.email,
      accountType: user.accountType,
      sv: sessionVersion,
      typ: 'access' as const,
    });
  }

  private toAuthUserDto(user: {
    id: string;
    email: string;
    fullName: string;
    accountType: 'STAFF' | 'MERCHANT' | 'SYSTEM';
    isActive: boolean;
    mustChangePassword: boolean;
    userRoles: {
      role: {
        id: string;
        code: string;
        nameAr: string;
        nameEn: string;
        rolePermissions: { permission: { code: string } }[];
      };
    }[];
  }): AuthUserDto {
    const permissionSet = new Set<string>();
    for (const ur of user.userRoles) {
      for (const rp of ur.role.rolePermissions) {
        permissionSet.add(rp.permission.code);
      }
    }

    const permissions =
      user.accountType === 'MERCHANT'
        ? [...permissionSet].filter((code) => findForbiddenMerchantPermissions([code]).length === 0)
        : [...permissionSet];

    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      accountType: user.accountType,
      isActive: user.isActive,
      mustChangePassword: user.mustChangePassword,
      roles: user.userRoles.map((ur) => ({
        id: ur.role.id,
        code: ur.role.code,
        nameAr: ur.role.nameAr,
        nameEn: ur.role.nameEn,
      })),
      permissions: permissions.sort(),
    };
  }
}
