import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  ListDuplicateCandidatesQuerySchema,
  PERMISSIONS,
  ReviewDuplicateCandidateSchema,
  UuidSchema,
  type CursorPaginatedResponse,
  type DuplicateCandidateSummaryDto,
  type ListDuplicateCandidatesQuery,
  type ReviewDuplicateCandidateInput,
} from '@sanad/shared';
import {
  AllowedAccountTypes,
  CurrentUser,
  ReqContext,
  RequirePermissions,
} from '../../common/decorators/auth.decorators.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedUser, RequestContext } from '../../common/types/auth.types.js';
import { DuplicateReviewService } from './duplicate-review.service.js';

@ApiTags('duplicate-candidates')
@ApiBearerAuth()
@AllowedAccountTypes('STAFF', 'SYSTEM')
@Controller('duplicate-candidates')
export class DuplicateReviewController {
  constructor(private readonly service: DuplicateReviewService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.BENEFICIARIES_READ)
  @ApiOperation({ summary: 'List explainable duplicate candidate pairs with cursor pagination' })
  list(
    @Query(new ZodValidationPipe(ListDuplicateCandidatesQuerySchema))
    query: ListDuplicateCandidatesQuery,
  ): Promise<CursorPaginatedResponse<DuplicateCandidateSummaryDto>> {
    return this.service.list(query);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.BENEFICIARIES_READ)
  @ApiOperation({ summary: 'Get side-by-side duplicate candidate details and matching reasons' })
  findById(
    @Param('id', new ZodValidationPipe(UuidSchema)) id: string,
  ): Promise<DuplicateCandidateSummaryDto> {
    return this.service.findById(id);
  }

  @Post(':id/review')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.BENEFICIARIES_MERGE_REVIEW)
  @ApiOperation({
    summary: 'Record explicit human decision (confirm, dismiss, or defer) — never auto-merges',
  })
  review(
    @Param('id', new ZodValidationPipe(UuidSchema)) id: string,
    @Body(new ZodValidationPipe(ReviewDuplicateCandidateSchema))
    body: ReviewDuplicateCandidateInput,
    @CurrentUser() actor: AuthenticatedUser,
    @ReqContext() ctx: RequestContext,
  ): Promise<DuplicateCandidateSummaryDto> {
    return this.service.review(id, body, actor, ctx);
  }

  @Post('scan/:beneficiaryId')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.BENEFICIARIES_WRITE)
  @ApiOperation({ summary: 'Run bounded indexed duplicate candidate scan for one beneficiary' })
  async scan(
    @Param('beneficiaryId', new ZodValidationPipe(UuidSchema)) beneficiaryId: string,
    @CurrentUser() actor: AuthenticatedUser,
    @ReqContext() ctx: RequestContext,
  ): Promise<{ candidatesFlagged: number }> {
    const candidatesFlagged = await this.service.scanForBeneficiary(beneficiaryId, actor, ctx);
    return { candidatesFlagged };
  }
}
