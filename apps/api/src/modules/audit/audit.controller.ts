import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  ListAuditLogsQuerySchema,
  PERMISSIONS,
  type AuditLogDto,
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

  @Get()
  @AllowedAccountTypes('STAFF', 'SYSTEM')
  @RequirePermissions(PERMISSIONS.AUDIT_LOGS_READ)
  @ApiOperation({ summary: 'List append-only audit logs with server-side pagination' })
  list(
    @Query(new ZodValidationPipe(ListAuditLogsQuerySchema)) query: ListAuditLogsQuery,
  ): Promise<PaginatedResponse<AuditLogDto>> {
    return this.auditService.list(query);
  }
}
