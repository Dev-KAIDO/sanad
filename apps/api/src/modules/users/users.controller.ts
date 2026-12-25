import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  AdminResetPasswordSchema,
  CreateUserSchema,
  ListUsersCursorQuerySchema,
  ListUsersQuerySchema,
  PERMISSIONS,
  UpdateUserSchema,
  UuidSchema,
  type AdminResetPasswordInput,
  type CreateUserInput,
  type CursorPaginatedResponse,
  type ListUsersCursorQuery,
  type ListUsersQuery,
  type PaginatedResponse,
  type UpdateUserInput,
  type UserSummaryDto,
} from '@sanad/shared';
import {
  AllowedAccountTypes,
  CurrentUser,
  ReqContext,
  RequirePermissions,
} from '../../common/decorators/auth.decorators.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedUser, RequestContext } from '../../common/types/auth.types.js';
import { UsersService } from './users.service.js';

@ApiTags('users')
@ApiBearerAuth()
@AllowedAccountTypes('STAFF', 'SYSTEM')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.USERS_READ)
  @ApiOperation({ summary: 'List users with bounded offset pagination (suitable for admin UI)' })
  list(
    @Query(new ZodValidationPipe(ListUsersQuerySchema)) query: ListUsersQuery,
  ): Promise<PaginatedResponse<UserSummaryDto>> {
    return this.usersService.list(query);
  }

  @Get('cursor')
  @RequirePermissions(PERMISSIONS.USERS_READ)
  @ApiOperation({
    summary: 'List users using keyset (cursor) pagination with zero COUNT(*) overhead',
  })
  listCursor(
    @Query(new ZodValidationPipe(ListUsersCursorQuerySchema)) query: ListUsersCursorQuery,
  ): Promise<CursorPaginatedResponse<UserSummaryDto>> {
    return this.usersService.listCursor(query);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.USERS_READ)
  @ApiOperation({ summary: 'Get a single user summary by UUID' })
  findById(@Param('id', new ZodValidationPipe(UuidSchema)) id: string): Promise<UserSummaryDto> {
    return this.usersService.findById(id);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.USERS_CREATE)
  @ApiOperation({ summary: 'Create a new staff or merchant account' })
  create(
    @Body(new ZodValidationPipe(CreateUserSchema)) body: CreateUserInput,
    @CurrentUser() actor: AuthenticatedUser,
    @ReqContext() ctx: RequestContext,
  ): Promise<UserSummaryDto> {
    return this.usersService.create(body, actor, ctx);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.USERS_UPDATE)
  @ApiOperation({
    summary: 'Update user profile, status, or roles (revokes sessions on deactivation/role change)',
  })
  update(
    @Param('id', new ZodValidationPipe(UuidSchema)) id: string,
    @Body(new ZodValidationPipe(UpdateUserSchema)) body: UpdateUserInput,
    @CurrentUser() actor: AuthenticatedUser,
    @ReqContext() ctx: RequestContext,
  ): Promise<UserSummaryDto> {
    return this.usersService.update(id, body, actor, ctx);
  }

  @Post(':id/reset-password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(PERMISSIONS.USERS_UPDATE)
  @ApiOperation({
    summary: 'Reset user password and immediately revoke all active access/refresh sessions',
  })
  resetPassword(
    @Param('id', new ZodValidationPipe(UuidSchema)) id: string,
    @Body(new ZodValidationPipe(AdminResetPasswordSchema)) body: AdminResetPasswordInput,
    @CurrentUser() actor: AuthenticatedUser,
    @ReqContext() ctx: RequestContext,
  ): Promise<void> {
    return this.usersService.resetPassword(id, body, actor, ctx);
  }
}
