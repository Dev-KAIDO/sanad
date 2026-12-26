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
  AddFamilyMemberSchema,
  CreateFamilySchema,
  EndFamilyMembershipSchema,
  ListFamiliesQuerySchema,
  PERMISSIONS,
  UpdateFamilyMembershipSchema,
  UpdateFamilySchema,
  UuidSchema,
  type AddFamilyMemberInput,
  type CreateFamilyInput,
  type CursorPaginatedResponse,
  type EndFamilyMembershipInput,
  type FamilyDetailDto,
  type FamilySummaryDto,
  type ListFamiliesQuery,
  type UpdateFamilyInput,
  type UpdateFamilyMembershipInput,
} from '@sanad/shared';
import {
  AllowedAccountTypes,
  CurrentUser,
  ReqContext,
  RequirePermissions,
} from '../../common/decorators/auth.decorators.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedUser, RequestContext } from '../../common/types/auth.types.js';
import { FamiliesService } from './families.service.js';

@ApiTags('families')
@ApiBearerAuth()
@AllowedAccountTypes('STAFF', 'SYSTEM')
@Controller('families')
export class FamiliesController {
  constructor(private readonly service: FamiliesService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.BENEFICIARIES_READ)
  @ApiOperation({ summary: 'List families with Arabic normalized search and keyset pagination' })
  list(
    @Query(new ZodValidationPipe(ListFamiliesQuerySchema)) query: ListFamiliesQuery,
  ): Promise<CursorPaginatedResponse<FamilySummaryDto>> {
    return this.service.list(query);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.BENEFICIARIES_READ)
  @ApiOperation({ summary: 'Get family detail, active members, and full membership history' })
  findById(@Param('id', new ZodValidationPipe(UuidSchema)) id: string): Promise<FamilyDetailDto> {
    return this.service.findById(id);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.BENEFICIARIES_WRITE)
  @ApiOperation({ summary: 'Create a family record with optional household head assignment' })
  create(
    @Body(new ZodValidationPipe(CreateFamilySchema)) body: CreateFamilyInput,
    @CurrentUser() actor: AuthenticatedUser,
    @ReqContext() ctx: RequestContext,
  ): Promise<FamilyDetailDto> {
    return this.service.create(body, actor, ctx);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.BENEFICIARIES_WRITE)
  @ApiOperation({ summary: 'Update family details with optimistic concurrency version check' })
  update(
    @Param('id', new ZodValidationPipe(UuidSchema)) id: string,
    @Body(new ZodValidationPipe(UpdateFamilySchema)) body: UpdateFamilyInput,
    @CurrentUser() actor: AuthenticatedUser,
    @ReqContext() ctx: RequestContext,
  ): Promise<FamilyDetailDto> {
    return this.service.update(id, body, actor, ctx);
  }

  @Post(':id/members')
  @RequirePermissions(PERMISSIONS.BENEFICIARIES_WRITE)
  @ApiOperation({ summary: 'Add or transfer a beneficiary into this family (preserves history)' })
  addMember(
    @Param('id', new ZodValidationPipe(UuidSchema)) id: string,
    @Body(new ZodValidationPipe(AddFamilyMemberSchema)) body: AddFamilyMemberInput,
    @CurrentUser() actor: AuthenticatedUser,
    @ReqContext() ctx: RequestContext,
  ): Promise<FamilyDetailDto> {
    return this.service.addMember(id, body, actor, ctx);
  }

  @Patch(':id/members/:membershipId')
  @RequirePermissions(PERMISSIONS.BENEFICIARIES_WRITE)
  @ApiOperation({ summary: 'Update relationship type or safely promote a new family head' })
  updateMembership(
    @Param('id', new ZodValidationPipe(UuidSchema)) id: string,
    @Param('membershipId', new ZodValidationPipe(UuidSchema)) membershipId: string,
    @Body(new ZodValidationPipe(UpdateFamilyMembershipSchema)) body: UpdateFamilyMembershipInput,
    @CurrentUser() actor: AuthenticatedUser,
    @ReqContext() ctx: RequestContext,
  ): Promise<FamilyDetailDto> {
    return this.service.updateMembership(id, membershipId, body, actor, ctx);
  }

  @Post(':id/members/:membershipId/end')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.BENEFICIARIES_WRITE)
  @ApiOperation({ summary: 'End a family membership without deleting history' })
  endMembership(
    @Param('id', new ZodValidationPipe(UuidSchema)) id: string,
    @Param('membershipId', new ZodValidationPipe(UuidSchema)) membershipId: string,
    @Body(new ZodValidationPipe(EndFamilyMembershipSchema)) body: EndFamilyMembershipInput,
    @CurrentUser() actor: AuthenticatedUser,
    @ReqContext() ctx: RequestContext,
  ): Promise<FamilyDetailDto> {
    return this.service.endMembership(id, membershipId, body, actor, ctx);
  }
}
