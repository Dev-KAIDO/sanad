import { Injectable } from '@nestjs/common';
import type {
  AuditLogDto,
  CursorPaginatedResponse,
  ListAuditLogsCursorQuery,
  ListAuditLogsQuery,
  PaginatedResponse,
} from '@sanad/shared';
import type { Prisma } from '../../generated/prisma/client.js';
import {
  buildPaginationMeta,
  decodeKeysetCursor,
  encodeKeysetCursor,
  getOffsetSkipTake,
} from '../../common/utils/pagination.util.js';
import { PrismaService } from '../database/prisma.service.js';

const SENSITIVE_KEY_PATTERN =
  /password|secret|token|authorization|cookie|apikey|api_key|credential|refresh/i;

// Exact non-secret metadata keys that happen to contain "token" or "password" in their name.
const SAFE_METADATA_KEYS = new Set(['tokenFamilyId', 'mustChangePassword']);

const AUDIT_LOG_SELECT = {
  id: true,
  actorUserId: true,
  action: true,
  entityType: true,
  entityId: true,
  requestId: true,
  ipAddress: true,
  metadata: true,
  createdAt: true,
  actor: {
    select: { email: true },
  },
} satisfies Prisma.AuditLogSelect;

export function sanitizeAuditMetadata(
  input: Record<string, unknown> | undefined | null,
): Prisma.InputJsonValue | undefined {
  if (!input) return undefined;
  const cleaned = sanitizeValue(input, 0);
  return cleaned as Prisma.InputJsonValue;
}

function sanitizeValue(value: unknown, depth: number): unknown {
  if (depth > 4) return '[TRUNCATED]';
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => sanitizeValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (!SAFE_METADATA_KEYS.has(key) && SENSITIVE_KEY_PATTERN.test(key)) {
        out[key] = '[REDACTED]';
      } else {
        out[key] = sanitizeValue(val, depth + 1);
      }
    }
    return out;
  }
  if (typeof value === 'string' && value.length > 500) {
    return `${value.slice(0, 500)}…`;
  }
  return value;
}

export interface AuditWriteInput {
  actorUserId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  requestId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(input: AuditWriteInput, tx?: Prisma.TransactionClient): Promise<void> {
    const client = tx ?? this.prisma;
    const metadata = sanitizeAuditMetadata(input.metadata);
    await client.auditLog.create({
      data: {
        actorUserId: input.actorUserId ?? null,
        action: input.action.toLowerCase(),
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        requestId: input.requestId ?? null,
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
        ...(metadata !== undefined ? { metadata } : {}),
      },
    });
  }

  /**
   * Keyset (cursor) pagination using idx_audit_logs_*_created_id_desc with zero COUNT(*).
   * Preferred endpoint for high-volume append-only audit logs.
   */
  async listCursor(query: ListAuditLogsCursorQuery): Promise<CursorPaginatedResponse<AuditLogDto>> {
    const andFilters: Prisma.AuditLogWhereInput[] = [];
    if (query.action) {
      // Uses varchar_pattern_ops prefix index instead of unindexed ILIKE '%...%'.
      andFilters.push({ action: { startsWith: query.action.toLowerCase() } });
    }
    if (query.entityType) {
      andFilters.push({ entityType: query.entityType });
    }
    if (query.actorUserId) {
      andFilters.push({ actorUserId: query.actorUserId });
    }
    if (query.cursor) {
      const decoded = decodeKeysetCursor(query.cursor);
      andFilters.push({
        OR: [
          { createdAt: { lt: decoded.createdAt } },
          { createdAt: decoded.createdAt, id: { lt: decoded.id } },
        ],
      });
    }

    const rows = await this.prisma.auditLog.findMany({
      where: andFilters.length > 0 ? { AND: andFilters } : undefined,
      take: query.limit + 1,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: AUDIT_LOG_SELECT,
    });

    const hasMore = rows.length > query.limit;
    const pageRows = hasMore ? rows.slice(0, query.limit) : rows;
    const last = pageRows[pageRows.length - 1];

    return {
      data: pageRows.map(mapAuditLog),
      meta: {
        limit: query.limit,
        hasMore,
        nextCursor: hasMore && last ? encodeKeysetCursor(last.createdAt, last.id) : null,
      },
    };
  }

  async list(query: ListAuditLogsQuery): Promise<PaginatedResponse<AuditLogDto>> {
    const where: Prisma.AuditLogWhereInput = {};
    if (query.action) {
      where.action = { startsWith: query.action.toLowerCase() };
    }
    if (query.entityType) {
      where.entityType = query.entityType;
    }
    if (query.actorUserId) {
      where.actorUserId = query.actorUserId;
    }

    const { skip, take } = getOffsetSkipTake(query.page, query.limit);

    const [rows, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        skip,
        take,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: AUDIT_LOG_SELECT,
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return {
      data: rows.map(mapAuditLog),
      meta: buildPaginationMeta(query.page, query.limit, total),
    };
  }
}

function mapAuditLog(row: {
  id: string;
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  metadata: Prisma.JsonValue | null;
  createdAt: Date;
  actor: { email: string } | null;
}): AuditLogDto {
  return {
    id: row.id,
    actorUserId: row.actorUserId,
    actorEmail: row.actor?.email ?? null,
    action: row.action,
    entityType: row.entityType,
    entityId: row.entityId,
    requestId: row.requestId,
    ipAddress: row.ipAddress,
    metadata:
      row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
        ? (row.metadata as Record<string, unknown>)
        : null,
    createdAt: row.createdAt.toISOString(),
  };
}
