import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  API_PREFIX,
  LoginSchema,
  REFRESH_COOKIE_NAME,
  type AuthSessionResponse,
  type AuthUserDto,
  type LoginInput,
} from '@sanad/shared';
import type { Request, Response } from 'express';
import { CurrentUser, Public, ReqContext } from '../../common/decorators/auth.decorators.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedUser, RequestContext } from '../../common/types/auth.types.js';
import { APP_ENV_TOKEN, type AppEnv } from '../config/config.tokens.js';
import { AuthService } from './auth.service.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    @Inject(APP_ENV_TOKEN) private readonly env: AppEnv,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Throttle({ auth: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Authenticate with email and password (issues access JWT + HttpOnly refresh cookie)',
  })
  async login(
    @Body(new ZodValidationPipe(LoginSchema)) body: LoginInput,
    @ReqContext() ctx: RequestContext,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSessionResponse> {
    const result = await this.authService.login(body, ctx);
    this.setRefreshCookie(res, result.refreshToken, result.refreshExpiresAt);
    return result.session;
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @Throttle({ auth: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Rotate refresh cookie and issue a new short-lived access JWT' })
  async refresh(
    @Req() req: Request,
    @ReqContext() ctx: RequestContext,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSessionResponse> {
    const cookieValue = readRefreshCookie(req);
    const result = await this.authService.refresh(cookieValue, ctx);
    this.setRefreshCookie(res, result.refreshToken, result.refreshExpiresAt);
    return result.session;
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke current refresh token family and clear auth cookie' })
  async logout(
    @Req() req: Request,
    @ReqContext() ctx: RequestContext,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    const cookieValue = readRefreshCookie(req);
    await this.authService.logout(cookieValue, ctx);
    res.clearCookie(REFRESH_COOKIE_NAME, {
      httpOnly: true,
      secure: this.env.COOKIE_SECURE,
      sameSite: this.env.COOKIE_SAME_SITE,
      path: `${API_PREFIX}/auth`,
    });
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get authenticated user profile, roles, and effective permissions' })
  me(@CurrentUser() user: AuthenticatedUser): Promise<AuthUserDto> {
    return this.authService.getMe(user.id);
  }

  private setRefreshCookie(res: Response, token: string, expiresAt: Date): void {
    res.cookie(REFRESH_COOKIE_NAME, token, {
      httpOnly: true,
      secure: this.env.COOKIE_SECURE,
      sameSite: this.env.COOKIE_SAME_SITE,
      path: `${API_PREFIX}/auth`,
      expires: expiresAt,
    });
  }
}

function readRefreshCookie(req: Request): string | undefined {
  const cookies = (req as Request & { cookies?: Record<string, unknown> }).cookies;
  const value = cookies?.[REFRESH_COOKIE_NAME];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}
