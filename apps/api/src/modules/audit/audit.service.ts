import { Injectable } from '@nestjs/common';
import type { AuditLogDto, ListAuditLogsQuery, PaginatedResponse } from '@sanad/shared';
import type { Prisma } from '../../generated/prisma/client.js';
import { buildPaginationMeta, getOffsetSkipTake } from '../../common/utils/pagination.util.js';
import { PrismaService } from '../database/prisma.service.js';

const SENSITIVE_KEY_PATTERN =
  /password|secret|token|authorization|cookie|apikey|api_key|credential|refresh/i;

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
      if (SENSITIVE_KEY_PATTERN.test(key)) {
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
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        requestId: input.requestId ?? null,
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
        ...(metadata !== undefined ? { metadata } : {}),
      },
    });
  }

  async list(query: ListAuditLogsQuery): Promise<PaginatedResponse<AuditLogDto>> {
    const where: Prisma.AuditLogWhereInput = {};
    if (query.action) {
      where.action = { contains: query.action, mode: 'insensitive' };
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
        select: {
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
        },
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return {
      data: rows.map((row) => ({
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
      })),
      meta: buildPaginationMeta(query.page, query.limit, total),
    };
  }
}
