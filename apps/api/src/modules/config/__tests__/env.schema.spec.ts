import { describe, expect, it } from 'vitest';
import { validateEnv } from '../env.schema.js';

const BASE_ENV = {
  NODE_ENV: 'development',
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/sanad_dev',
  JWT_ACCESS_SECRET: 'a-very-long-random-secret-key-for-testing-123456',
};

describe('Environment validation (fail-closed)', () => {
  it('accepts valid development config and enables swagger by default', () => {
    const env = validateEnv(BASE_ENV);
    expect(env.PORT).toBe(3000);
    expect(env.corsOriginsList).toEqual(['http://localhost:5173']);
    expect(env.swaggerEnabled).toBe(true);
  });

  it('rejects short JWT secrets', () => {
    expect(() => validateEnv({ ...BASE_ENV, JWT_ACCESS_SECRET: 'too-short' })).toThrow(
      /JWT_ACCESS_SECRET/,
    );
  });

  it('rejects insecure production configurations', () => {
    expect(() =>
      validateEnv({
        ...BASE_ENV,
        NODE_ENV: 'production',
        COOKIE_SECURE: 'false',
        CORS_ORIGINS: '*',
        JWT_ACCESS_SECRET: 'REPLACE_WITH_012345678901234567890123456789012',
      }),
    ).toThrow(/Invalid environment configuration/);
  });

  it('auto-disables swagger in production unless explicitly enabled', () => {
    const env = validateEnv({
      ...BASE_ENV,
      NODE_ENV: 'production',
      COOKIE_SECURE: 'true',
      CORS_ORIGINS: 'https://admin.sanad.org',
    });
    expect(env.swaggerEnabled).toBe(false);
  });
});
