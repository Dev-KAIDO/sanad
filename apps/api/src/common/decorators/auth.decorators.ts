import { SetMetadata, createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { REQUEST_ID_HEADER, type AccountType, type PermissionCode } from '@sanad/shared';
import type { Request } from 'express';
import type { AuthenticatedUser, RequestContext } from '../types/auth.types.js';

export const IS_PUBLIC_KEY = 'sanad:isPublic';
export const REQUIRED_PERMISSIONS_KEY = 'sanad:requiredPermissions';
export const ALLOWED_ACCOUNT_TYPES_KEY = 'sanad:allowedAccountTypes';

export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const RequirePermissions = (...permissions: PermissionCode[]) =>
  SetMetadata(REQUIRED_PERMISSIONS_KEY, permissions);

export const AllowedAccountTypes = (...accountTypes: AccountType[]) =>
  SetMetadata(ALLOWED_ACCOUNT_TYPES_KEY, accountTypes);

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser => {
    const request = ctx.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    if (!request.user) {
      throw new Error('Authenticated user missing on protected route context.');
    }
    return request.user;
  },
);

export const ReqContext = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): RequestContext => {
    const request = ctx.switchToHttp().getRequest<Request & { id?: string }>();
    const headerId = request.headers[REQUEST_ID_HEADER];
    const requestId =
      typeof request.id === 'string'
        ? request.id
        : typeof headerId === 'string'
          ? headerId
          : 'unknown';
    const userAgentHeader = request.headers['user-agent'];

    return {
      requestId,
      ipAddress: request.ip ?? null,
      userAgent: typeof userAgentHeader === 'string' ? userAgentHeader.slice(0, 300) : null,
    };
  },
);
