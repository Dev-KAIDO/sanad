import { Global, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_ENV_TOKEN } from './config.tokens.js';
import { validateEnv, type AppEnv } from './env.schema.js';

@Global()
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      validate: (raw) => {
        const validated = validateEnv(raw);
        return validated as unknown as Record<string, unknown>;
      },
    }),
  ],
  providers: [
    {
      provide: APP_ENV_TOKEN,
      inject: [ConfigService],
      useFactory: (config: ConfigService): AppEnv => ({
        NODE_ENV: config.getOrThrow('NODE_ENV'),
        PORT: config.getOrThrow('PORT'),
        LOG_LEVEL: config.getOrThrow('LOG_LEVEL'),
        DATABASE_URL: config.getOrThrow('DATABASE_URL'),
        DB_POOL_MAX: config.getOrThrow('DB_POOL_MAX'),
        CORS_ORIGINS: config.getOrThrow('CORS_ORIGINS'),
        JWT_ACCESS_SECRET: config.getOrThrow('JWT_ACCESS_SECRET'),
        JWT_ACCESS_TTL_SECONDS: config.getOrThrow('JWT_ACCESS_TTL_SECONDS'),
        REFRESH_TOKEN_TTL_DAYS: config.getOrThrow('REFRESH_TOKEN_TTL_DAYS'),
        COOKIE_SECURE: config.getOrThrow('COOKIE_SECURE'),
        COOKIE_SAME_SITE: config.getOrThrow('COOKIE_SAME_SITE'),
        AUTH_RATE_LIMIT_MAX: config.getOrThrow('AUTH_RATE_LIMIT_MAX'),
        AUTH_RATE_LIMIT_TTL_MS: config.getOrThrow('AUTH_RATE_LIMIT_TTL_MS'),
        AUTH_MAX_FAILED_LOGINS: config.getOrThrow('AUTH_MAX_FAILED_LOGINS'),
        AUTH_LOCKOUT_MINUTES: config.getOrThrow('AUTH_LOCKOUT_MINUTES'),
        SWAGGER_ENABLED: config.get('SWAGGER_ENABLED'),
        corsOriginsList: config.getOrThrow('corsOriginsList'),
        swaggerEnabled: config.getOrThrow('swaggerEnabled'),
      }),
    },
  ],
  exports: [APP_ENV_TOKEN],
})
export class AppConfigModule {}
