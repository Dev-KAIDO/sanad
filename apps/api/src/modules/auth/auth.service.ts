import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  findForbiddenMerchantPermissions,
  type AuthSessionResponse,
  type AuthUserDto,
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
      select: {
        id: true,
        email: true,
        passwordHash: true,
        fullName: true,
        accountType: true,
        isActive: true,
        mustChangePassword: true,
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
      },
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
      const nextCount = user.failedLoginCount + 1;
      const shouldLock = nextCount >= this.env.AUTH_MAX_FAILED_LOGINS;
      const lockedUntil = shouldLock
        ? new Date(now.getTime() + this.env.AUTH_LOCKOUT_MINUTES * 60_000)
        : null;

      await this.prisma.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: user.id },
          data: {
            failedLoginCount: shouldLock ? 0 : nextCount,
            lockedUntil,
          },
        });
        await this.auditService.log(
          {
            actorUserId: user.id,
            action: shouldLock ? 'auth.account_locked' : 'auth.login_failed',
            entityType: 'user',
            entityId: user.id,
            requestId: ctx.requestId,
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
            metadata: { failedAttempts: nextCount },
          },
          tx,
        );
      });

      throw new UnauthorizedException('البريد الإلكتروني أو كلمة المرور غير صحيحة.');
    }

    const refreshToken = this.passwordService.generateOpaqueToken();
    const refreshTokenHash = this.passwordService.hashToken(refreshToken);
    const refreshExpiresAt = new Date(
      now.getTime() + this.env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60_000,
    );
    const tokenFamilyId = crypto.randomUUID();

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: {
          failedLoginCount: 0,
          lockedUntil: null,
          lastLoginAt: now,
        },
      });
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
    });

    const userDto = this.toAuthUserDto(user);
    const accessToken = await this.signAccessToken(userDto);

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
    const accessToken = await this.signAccessToken(userDto);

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

  private signAccessToken(user: AuthUserDto): Promise<string> {
    return this.jwtService.signAsync({
      sub: user.id,
      email: user.email,
      accountType: user.accountType,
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
