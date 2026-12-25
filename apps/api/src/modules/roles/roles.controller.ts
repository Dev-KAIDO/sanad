import { Body, Controller, Get, Param, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CreateRoleSchema,
  PERMISSIONS,
  UpdateRolePermissionsSchema,
  UuidSchema,
  type CreateRoleInput,
  type PermissionDto,
  type RoleDto,
  type UpdateRolePermissionsInput,
} from '@sanad/shared';
import {
  AllowedAccountTypes,
  CurrentUser,
  ReqContext,
  RequirePermissions,
} from '../../common/decorators/auth.decorators.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedUser, RequestContext } from '../../common/types/auth.types.js';
import { RolesService } from './roles.service.js';

@ApiTags('roles')
@ApiBearerAuth()
@AllowedAccountTypes('STAFF', 'SYSTEM')
@Controller('roles')
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.ROLES_READ)
  @ApiOperation({ summary: 'List all roles with assigned permission codes and user counts' })
  listRoles(): Promise<RoleDto[]> {
    return this.rolesService.listRoles();
  }

  @Get('permissions')
  @RequirePermissions(PERMISSIONS.ROLES_READ)
  @ApiOperation({ summary: 'List full granular permission catalog (active and reserved)' })
  listPermissions(): Promise<PermissionDto[]> {
    return this.rolesService.listPermissions();
  }

  @Post()
  @RequirePermissions(PERMISSIONS.ROLES_MANAGE)
  @ApiOperation({ summary: 'Create a custom RBAC role' })
  createRole(
    @Body(new ZodValidationPipe(CreateRoleSchema)) body: CreateRoleInput,
    @CurrentUser() actor: AuthenticatedUser,
    @ReqContext() ctx: RequestContext,
  ): Promise<RoleDto> {
    return this.rolesService.createRole(body, actor, ctx);
  }

  @Put(':id/permissions')
  @RequirePermissions(PERMISSIONS.ROLES_MANAGE)
  @ApiOperation({ summary: 'Replace permissions assigned to a role (enforces merchant isolation)' })
  updatePermissions(
    @Param('id', new ZodValidationPipe(UuidSchema)) id: string,
    @Body(new ZodValidationPipe(UpdateRolePermissionsSchema)) body: UpdateRolePermissionsInput,
    @CurrentUser() actor: AuthenticatedUser,
    @ReqContext() ctx: RequestContext,
  ): Promise<RoleDto> {
    return this.rolesService.updateRolePermissions(id, body, actor, ctx);
  }
}
