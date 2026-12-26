import { ForbiddenException } from '@nestjs/common';
import { CSRF_HEADER_NAME, CSRF_HEADER_VALUE } from '@sanad/shared';
import { describe, expect, it } from 'vitest';
import type { AppEnv } from '../../config/config.tokens.js';
import { CsrfOriginGuard } from '../guards/csrf-origin.guard.js';

function makeContext(headers: Record<string, string | undefined>) {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ headers }),
    }),
  } as never;
}

describe('CsrfOriginGuard (cookie-authenticated endpoints)', () => {
  const env = {
    corsOriginsList: ['http://localhost:5173', 'https://admin.sanad.org'],
  } as AppEnv;
  const guard = new CsrfOriginGuard(env);

  it('allows valid Origin with matching CSRF header', () => {
    expect(
      guard.canActivate(
        makeContext({
          origin: 'http://localhost:5173',
          [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE,
        }),
      ),
    ).toBe(true);
  });

  it('allows valid Referer origin fallback when Origin is absent', () => {
    expect(
      guard.canActivate(
        makeContext({
          referer: 'https://admin.sanad.org/users?page=1',
          [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE,
        }),
      ),
    ).toBe(true);
  });

  it('rejects disallowed cross-origin requests even if CSRF header is set', () => {
    expect(() =>
      guard.canActivate(
        makeContext({
          origin: 'https://evil.example',
          [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE,
        }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('rejects Origin: null', () => {
    expect(() =>
      guard.canActivate(
        makeContext({
          origin: 'null',
          [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE,
        }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('rejects Sec-Fetch-Site: cross-site', () => {
    expect(() =>
      guard.canActivate(
        makeContext({
          origin: 'http://localhost:5173',
          'sec-fetch-site': 'cross-site',
          [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE,
        }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('rejects requests missing both Origin and Referer headers', () => {
    expect(() =>
      guard.canActivate(
        makeContext({
          [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE,
        }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('rejects disallowed Referer origin', () => {
    expect(() =>
      guard.canActivate(
        makeContext({
          referer: 'https://attacker.example/form.html',
          [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE,
        }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('rejects allowed Origin when CSRF custom header is missing or invalid', () => {
    expect(() =>
      guard.canActivate(
        makeContext({
          origin: 'http://localhost:5173',
        }),
      ),
    ).toThrow(ForbiddenException);

    expect(() =>
      guard.canActivate(
        makeContext({
          origin: 'http://localhost:5173',
          [CSRF_HEADER_NAME]: 'wrong',
        }),
      ),
    ).toThrow(ForbiddenException);
  });
});
