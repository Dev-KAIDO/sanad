import { BadRequestException } from '@nestjs/common';
import { UuidSchema, type OffsetPaginationMeta } from '@sanad/shared';

export function buildPaginationMeta(
  page: number,
  limit: number,
  total: number,
): OffsetPaginationMeta {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return {
    page,
    limit,
    total,
    totalPages,
    hasNext: page < totalPages,
    hasPrev: page > 1,
  };
}

export function getOffsetSkipTake(page: number, limit: number): { skip: number; take: number } {
  return {
    skip: (page - 1) * limit,
    take: limit,
  };
}

export interface KeysetCursor {
  createdAt: Date;
  id: string;
}

export function encodeKeysetCursor(createdAt: Date, id: string): string {
  const payload = JSON.stringify({ c: createdAt.toISOString(), i: id });
  return Buffer.from(payload, 'utf8').toString('base64url');
}

export function decodeKeysetCursor(raw: string): KeysetCursor {
  try {
    const json = Buffer.from(raw, 'base64url').toString('utf8');
    const parsed = JSON.parse(json) as { c?: unknown; i?: unknown };
    if (typeof parsed.c !== 'string' || typeof parsed.i !== 'string') {
      throw new Error('Malformed cursor fields');
    }
    const idCheck = UuidSchema.safeParse(parsed.i);
    const createdAt = new Date(parsed.c);
    if (!idCheck.success || Number.isNaN(createdAt.getTime())) {
      throw new Error('Invalid cursor values');
    }
    return { createdAt, id: idCheck.data };
  } catch {
    throw new BadRequestException('مؤشر الترقيم (cursor) غير صالح.');
  }
}
