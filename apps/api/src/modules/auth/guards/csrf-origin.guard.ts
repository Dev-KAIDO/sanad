import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { CSRF_HEADER_NAME, CSRF_HEADER_VALUE } from '@sanad/shared';
import type { Request } from 'express';
import { APP_ENV_TOKEN, type AppEnv } from '../../config/config.tokens.js';

/**
 * Defense-in-depth CSRF guard for cookie-authenticated endpoints (/auth/refresh, /auth/logout).
 *
 * Does NOT rely on CORS alone:
 * 1. Rejects Fetch Metadata `Sec-Fetch-Site: cross-site`.
 * 2. Requires a strict allowlisted `Origin` (or `Referer` origin fallback) matching `env.corsOriginsList`.
 *    Rejects `Origin: null`, malformed URLs, unlisted origins, and requests missing both Origin & Referer.
 * 3. Requires the non-simple custom header `x-sanad-csrf: 1`, which HTML forms cannot attach and
 *    browsers block cross-origin without explicit CORS preflight approval.
 */
@Injectable()
export class CsrfOriginGuard implements CanActivate {
  private readonly logger = new Logger(CsrfOriginGuard.name);
  private readonly allowedOrigins: ReadonlySet<string>;

  constructor(@Inject(APP_ENV_TOKEN) env: AppEnv) {
    this.allowedOrigins = new Set(
      env.corsOriginsList
        .map(normalizeOrigin)
        .filter((origin): origin is string => origin !== null),
    );
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();

    const secFetchSite = readSingleHeader(request, 'sec-fetch-site');
    if (secFetchSite && secFetchSite.toLowerCase() === 'cross-site') {
      this.logger.warn(`Blocked cookie-auth request with Sec-Fetch-Site=cross-site`);
      throw new ForbiddenException('تم رفض الطلب لأسباب أمنية (مصدر عبر موقع غير مصرح به).');
    }

    const originHeader = readSingleHeader(request, 'origin');
    const refererHeader = readSingleHeader(request, 'referer');

    let sourceOrigin: string | null = null;
    if (originHeader !== undefined) {
      if (originHeader.trim().toLowerCase() === 'null') {
        this.logger.warn('Blocked cookie-auth request with Origin: null');
        throw new ForbiddenException('تم رفض الطلب لأسباب أمنية (مصدر غير موثوق).');
      }
      sourceOrigin = normalizeOrigin(originHeader);
      if (!sourceOrigin) {
        this.logger.warn('Blocked cookie-auth request with malformed Origin header');
        throw new ForbiddenException('تم رفض الطلب لأسباب أمنية (ترويسة Origin غير صالحة).');
      }
    } else if (refererHeader !== undefined) {
      sourceOrigin = normalizeOrigin(refererHeader);
      if (!sourceOrigin) {
        this.logger.warn('Blocked cookie-auth request with malformed Referer header');
        throw new ForbiddenException('تم رفض الطلب لأسباب أمنية (ترويسة Referer غير صالحة).');
      }
    } else {
      this.logger.warn('Blocked cookie-auth request missing both Origin and Referer headers');
      throw new ForbiddenException('تم رفض الطلب لأسباب أمنية (مصدر الطلب مفقود).');
    }

    if (!this.allowedOrigins.has(sourceOrigin)) {
      this.logger.warn(`Blocked cookie-auth request from disallowed origin: ${sourceOrigin}`);
      throw new ForbiddenException('تم رفض الطلب لأسباب أمنية (المصدر غير مصرح به).');
    }

    const csrfHeader = readSingleHeader(request, CSRF_HEADER_NAME);
    if (csrfHeader !== CSRF_HEADER_VALUE) {
      this.logger.warn('Blocked cookie-auth request missing or invalid CSRF header');
      throw new ForbiddenException('تم رفض الطلب لأسباب أمنية (ترويسة الحماية CSRF مفقودة).');
    }

    return true;
  }
}

function readSingleHeader(request: Request, name: string): string | undefined {
  const value = request.headers[name];
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && typeof value[0] === 'string') return value[0];
  return undefined;
}

function normalizeOrigin(raw: string): string | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}
