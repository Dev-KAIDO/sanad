import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { findForbiddenMerchantPermissions } from '@sanad/shared';
import type { Request } from 'express';
import { IS_PUBLIC_KEY } from '../../../common/decorators/auth.decorators.js';
import type { AuthenticatedUser, JwtAccessPayload } from '../../../common/types/auth.types.js';
import { PrismaService } from '../../database/prisma.service.js';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();

    const authHeader = request.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('رمز المصادقة مفقود أو غير صالح.');
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      throw new UnauthorizedException('رمز المصادقة مفقود.');
    }

    let payload: JwtAccessPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtAccessPayload>(token);
    } catch {
      throw new UnauthorizedException('انتهت صلاحية الجلسة أو الرمز غير صالح.');
    }

    if (payload.typ !== 'access' || !payload.sub || typeof payload.sv !== 'number') {
      throw new UnauthorizedException('نوع رمز المصادقة غير صالح.');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        fullName: true,
        accountType: true,
        isActive: true,
        sessionVersion: true,
        deletedAt: true,
        userRoles: {
          select: {
            role: {
              select: {
                code: true,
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

    if (!user || !user.isActive || user.deletedAt !== null) {
      throw new UnauthorizedException('الحساب غير نشط أو غير موجود.');
    }

    if (payload.sv !== user.sessionVersion) {
      throw new UnauthorizedException('تم إبطال الجلسة، يُرجى تسجيل الدخول مجددًا.');
    }

    const roles = user.userRoles.map((ur) => ur.role.code);
    const permissionSet = new Set<string>();
    for (const ur of user.userRoles) {
      for (const rp of ur.role.rolePermissions) {
        permissionSet.add(rp.permission.code);
      }
    }

    // Defense-in-depth: strip any forbidden permissions for merchant accounts even if DB was tampered with.
    const permissions =
      user.accountType === 'MERCHANT'
        ? [...permissionSet].filter((code) => findForbiddenMerchantPermissions([code]).length === 0)
        : [...permissionSet];

    request.user = {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      accountType: user.accountType,
      roles,
      permissions,
    };

    return true;
  }
}
