import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AccountType } from '@sanad/shared';
import type { Request } from 'express';
import {
  ALLOWED_ACCOUNT_TYPES_KEY,
  IS_PUBLIC_KEY,
} from '../../../common/decorators/auth.decorators.js';
import type { AuthenticatedUser } from '../../../common/types/auth.types.js';

@Injectable()
export class AccountTypeGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const allowed = this.reflector.getAllAndOverride<AccountType[] | undefined>(
      ALLOWED_ACCOUNT_TYPES_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!allowed || allowed.length === 0) return true;

    const request = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    const user = request.user;
    if (!user || !allowed.includes(user.accountType)) {
      throw new ForbiddenException('نوع الحساب غير مخوّل للوصول إلى هذا القسم.');
    }

    return true;
  }
}
