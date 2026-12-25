import { z } from 'zod';
import { PAGINATION_DEFAULT_LIMIT, PAGINATION_MAX_LIMIT } from '../constants.js';

export const UuidSchema = z.uuid();

export const OffsetPaginationQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(PAGINATION_MAX_LIMIT).default(PAGINATION_DEFAULT_LIMIT),
});

export type OffsetPaginationQuery = z.infer<typeof OffsetPaginationQuerySchema>;

export interface OffsetPaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
  hasPrev: boolean;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: OffsetPaginationMeta;
}

/**
 * Cursor (keyset) pagination contract required for high-volume Phase 2+ tables
 * (beneficiaries, entitlements, distributions, large audit queries).
 */
export const CursorPaginationQuerySchema = z.strictObject({
  cursor: z.string().min(1).max(512).optional(),
  limit: z.coerce.number().int().min(1).max(PAGINATION_MAX_LIMIT).default(PAGINATION_DEFAULT_LIMIT),
});

export type CursorPaginationQuery = z.infer<typeof CursorPaginationQuerySchema>;

export interface CursorPaginatedResponse<T> {
  data: T[];
  meta: {
    limit: number;
    nextCursor: string | null;
    hasMore: boolean;
  };
}

/**
 * RFC 9457 ProblemDetails error envelope returned by the API.
 */
export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance: string;
  requestId: string;
  errors?: Record<string, string[]>;
}
