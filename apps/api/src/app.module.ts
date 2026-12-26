import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { REQUEST_ID_HEADER } from '@sanad/shared';
import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { LoggerModule } from 'nestjs-pino';
import { ProblemDetailsFilter } from './common/filters/problem-details.filter.js';
import { AuditModule } from './modules/audit/audit.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { AccountTypeGuard } from './modules/auth/guards/account-type.guard.js';
import { JwtAuthGuard } from './modules/auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from './modules/auth/guards/permissions.guard.js';
import { BeneficiariesModule } from './modules/beneficiaries/beneficiaries.module.js';
import { AppConfigModule } from './modules/config/app-config.module.js';
import { APP_ENV_TOKEN, type AppEnv } from './modules/config/config.tokens.js';
import { DatabaseModule } from './modules/database/database.module.js';
import { DuplicateReviewModule } from './modules/duplicate-review/duplicate-review.module.js';
import { FamiliesModule } from './modules/families/families.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { OrganizationModule } from './modules/organization/organization.module.js';
import { RolesModule } from './modules/roles/roles.module.js';
import { UsersModule } from './modules/users/users.module.js';

const SAFE_REQUEST_ID = /^[A-Za-z0-9._-]{8,64}$/;

@Module({
  imports: [
    AppConfigModule,
    LoggerModule.forRootAsync({
      inject: [APP_ENV_TOKEN],
      useFactory: (env: AppEnv) => ({
        pinoHttp: {
          level: env.LOG_LEVEL,
          genReqId: (req: IncomingMessage) => {
            const incoming = req.headers[REQUEST_ID_HEADER];
            if (typeof incoming === 'string' && SAFE_REQUEST_ID.test(incoming)) {
              return incoming;
            }
            return crypto.randomUUID();
          },
          redact: {
            paths: [
              'req.headers.authorization',
              'req.headers.cookie',
              'res.headers["set-cookie"]',
              '*.password',
              '*.passwordHash',
              '*.refreshToken',
              '*.accessToken',
              '*.secret',
            ],
            censor: '[REDACTED]',
          },
          transport:
            env.NODE_ENV === 'development'
              ? {
                  target: 'pino-pretty',
                  options: { singleLine: true, translateTime: 'SYS:standard' },
                }
              : undefined,
        },
      }),
    }),
    ThrottlerModule.forRootAsync({
      inject: [APP_ENV_TOKEN],
      useFactory: (env: AppEnv) => [
        {
          name: 'default',
          ttl: 60_000,
          limit: env.NODE_ENV === 'test' ? 500 : 120,
        },
        {
          name: 'auth',
          ttl: env.AUTH_RATE_LIMIT_TTL_MS,
          limit: env.AUTH_RATE_LIMIT_MAX,
          skipIf: (ctx) => {
            const req = ctx.switchToHttp().getRequest<{ path?: string; url?: string }>();
            const url = req.path ?? req.url ?? '';
            return !url.endsWith('/auth/login') && !url.endsWith('/auth/refresh');
          },
        },
      ],
    }),
    DatabaseModule,
    AuditModule,
    HealthModule,
    AuthModule,
    UsersModule,
    RolesModule,
    OrganizationModule,
    DuplicateReviewModule,
    BeneficiariesModule,
    FamiliesModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: ProblemDetailsFilter },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: AccountTypeGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
  ],
})
export class AppModule {}
