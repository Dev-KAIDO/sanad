import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  PERMISSIONS,
  UpdateOrganizationSchema,
  type OrganizationDto,
  type UpdateOrganizationInput,
} from '@sanad/shared';
import {
  AllowedAccountTypes,
  CurrentUser,
  ReqContext,
  RequirePermissions,
} from '../../common/decorators/auth.decorators.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedUser, RequestContext } from '../../common/types/auth.types.js';
import { OrganizationService } from './organization.service.js';

@ApiTags('organization')
@ApiBearerAuth()
@AllowedAccountTypes('STAFF', 'SYSTEM')
@Controller('organization')
export class OrganizationController {
  constructor(private readonly organizationService: OrganizationService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.ORGANIZATION_READ)
  @ApiOperation({ summary: 'Read single centralized organization configuration' })
  get(): Promise<OrganizationDto> {
    return this.organizationService.get();
  }

  @Patch()
  @RequirePermissions(PERMISSIONS.ORGANIZATION_MANAGE)
  @ApiOperation({ summary: 'Update centralized organization configuration' })
  update(
    @Body(new ZodValidationPipe(UpdateOrganizationSchema)) body: UpdateOrganizationInput,
    @CurrentUser() actor: AuthenticatedUser,
    @ReqContext() ctx: RequestContext,
  ): Promise<OrganizationDto> {
    return this.organizationService.update(body, actor, ctx);
  }
}
