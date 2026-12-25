import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { PermissionCode } from '@sanad/shared';
import type { Request } from 'express';
import {
  IS_PUBLIC_KEY,
  REQUIRED_PERMISSIONS_KEY,
} from '../../../common/decorators/auth.decorators.js';
import type { AuthenticatedUser } from '../../../common/types/auth.types.js';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const required = this.reflector.getAllAndOverride<PermissionCode[] | undefined>(
      REQUIRED_PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!required || required.length === 0) return true;

    const request = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    const user = request.user;
    if (!user) {
      throw new ForbiddenException('لا تملك صلاحية تنفيذ هذا الإجراء.');
    }

    const userPermissions = new Set(user.permissions);
    const hasAll = required.every((perm) => userPermissions.has(perm));
    if (!hasAll) {
      throw new ForbiddenException('ليس لديك الصلاحيات المطلوبة للوصول إلى هذا المورد.');
    }

    return true;
  }
}
