import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  ListAuditLogsCursorQuerySchema,
  ListAuditLogsQuerySchema,
  PERMISSIONS,
  type AuditLogDto,
  type CursorPaginatedResponse,
  type ListAuditLogsCursorQuery,
  type ListAuditLogsQuery,
  type PaginatedResponse,
} from '@sanad/shared';
import {
  AllowedAccountTypes,
  RequirePermissions,
} from '../../common/decorators/auth.decorators.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { AuditService } from './audit.service.js';

@ApiTags('audit-logs')
@ApiBearerAuth()
@Controller('audit-logs')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get('cursor')
  @AllowedAccountTypes('STAFF', 'SYSTEM')
  @RequirePermissions(PERMISSIONS.AUDIT_LOGS_READ)
  @ApiOperation({
    summary: 'List append-only audit logs using keyset (cursor) pagination (no COUNT(*))',
  })
  listCursor(
    @Query(new ZodValidationPipe(ListAuditLogsCursorQuerySchema)) query: ListAuditLogsCursorQuery,
  ): Promise<CursorPaginatedResponse<AuditLogDto>> {
    return this.auditService.listCursor(query);
  }

  @Get()
  @AllowedAccountTypes('STAFF', 'SYSTEM')
  @RequirePermissions(PERMISSIONS.AUDIT_LOGS_READ)
  @ApiOperation({
    summary: 'List append-only audit logs with bounded offset pagination (small datasets)',
  })
  list(
    @Query(new ZodValidationPipe(ListAuditLogsQuerySchema)) query: ListAuditLogsQuery,
  ): Promise<PaginatedResponse<AuditLogDto>> {
    return this.auditService.list(query);
  }
}
