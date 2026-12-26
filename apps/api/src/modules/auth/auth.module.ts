import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { APP_ENV_TOKEN, type AppEnv } from '../config/config.tokens.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { AccountTypeGuard } from './guards/account-type.guard.js';
import { CsrfOriginGuard } from './guards/csrf-origin.guard.js';
import { JwtAuthGuard } from './guards/jwt-auth.guard.js';
import { PermissionsGuard } from './guards/permissions.guard.js';
import { PasswordService } from './password.service.js';

@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [APP_ENV_TOKEN],
      useFactory: (env: AppEnv) => ({
        secret: env.JWT_ACCESS_SECRET,
        signOptions: {
          algorithm: 'HS256',
          expiresIn: env.JWT_ACCESS_TTL_SECONDS,
        },
        verifyOptions: {
          algorithms: ['HS256'],
        },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    PasswordService,
    CsrfOriginGuard,
    JwtAuthGuard,
    PermissionsGuard,
    AccountTypeGuard,
  ],
  exports: [
    AuthService,
    PasswordService,
    CsrfOriginGuard,
    JwtAuthGuard,
    PermissionsGuard,
    AccountTypeGuard,
    JwtModule,
  ],
})
export class AuthModule {}
