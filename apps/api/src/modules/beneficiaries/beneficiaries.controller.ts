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
  ArchiveRecordSchema,
  CreateBeneficiarySchema,
  ListBeneficiariesQuerySchema,
  PERMISSIONS,
  UpdateBeneficiarySchema,
  UuidSchema,
  type ArchiveRecordInput,
  type BeneficiaryDetailDto,
  type BeneficiarySummaryDto,
  type CreateBeneficiaryInput,
  type CreateBeneficiaryResponseDto,
  type CursorPaginatedResponse,
  type ListBeneficiariesQuery,
  type Phase2OverviewCountsDto,
  type UpdateBeneficiaryInput,
} from '@sanad/shared';
import {
  AllowedAccountTypes,
  CurrentUser,
  ReqContext,
  RequirePermissions,
} from '../../common/decorators/auth.decorators.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedUser, RequestContext } from '../../common/types/auth.types.js';
import { BeneficiariesService } from './beneficiaries.service.js';

@ApiTags('beneficiaries')
@ApiBearerAuth()
@AllowedAccountTypes('STAFF', 'SYSTEM')
@Controller('beneficiaries')
export class BeneficiariesController {
  constructor(private readonly service: BeneficiariesService) {}

  @Get('overview-counts')
  @RequirePermissions(PERMISSIONS.BENEFICIARIES_READ)
  @ApiOperation({
    summary: 'Return real counts of active beneficiaries, families, and pending duplicates',
  })
  overviewCounts(): Promise<Phase2OverviewCountsDto> {
    return this.service.overviewCounts();
  }

  @Get()
  @RequirePermissions(PERMISSIONS.BENEFICIARIES_READ)
  @ApiOperation({
    summary: 'List beneficiaries with Arabic normalized search and keyset pagination',
  })
  list(
    @Query(new ZodValidationPipe(ListBeneficiariesQuerySchema)) query: ListBeneficiariesQuery,
  ): Promise<CursorPaginatedResponse<BeneficiarySummaryDto>> {
    return this.service.list(query);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.BENEFICIARIES_READ)
  @ApiOperation({ summary: 'Get beneficiary detail, membership history, and duplicate candidates' })
  findById(
    @Param('id', new ZodValidationPipe(UuidSchema)) id: string,
  ): Promise<BeneficiaryDetailDto> {
    return this.service.findById(id);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.BENEFICIARIES_WRITE)
  @ApiOperation({ summary: 'Create a beneficiary and run advisory duplicate candidate detection' })
  create(
    @Body(new ZodValidationPipe(CreateBeneficiarySchema)) body: CreateBeneficiaryInput,
    @CurrentUser() actor: AuthenticatedUser,
    @ReqContext() ctx: RequestContext,
  ): Promise<CreateBeneficiaryResponseDto> {
    return this.service.create(body, actor, ctx);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.BENEFICIARIES_WRITE)
  @ApiOperation({ summary: 'Update a beneficiary with optimistic concurrency version check' })
  update(
    @Param('id', new ZodValidationPipe(UuidSchema)) id: string,
    @Body(new ZodValidationPipe(UpdateBeneficiarySchema)) body: UpdateBeneficiaryInput,
    @CurrentUser() actor: AuthenticatedUser,
    @ReqContext() ctx: RequestContext,
  ): Promise<BeneficiaryDetailDto> {
    return this.service.update(id, body, actor, ctx);
  }

  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.BENEFICIARIES_WRITE)
  @ApiOperation({
    summary: 'Archive a beneficiary while preserving full history (never hard-deletes)',
  })
  archive(
    @Param('id', new ZodValidationPipe(UuidSchema)) id: string,
    @Body(new ZodValidationPipe(ArchiveRecordSchema)) body: ArchiveRecordInput,
    @CurrentUser() actor: AuthenticatedUser,
    @ReqContext() ctx: RequestContext,
  ): Promise<BeneficiaryDetailDto> {
    return this.service.archive(id, body, actor, ctx);
  }
}
