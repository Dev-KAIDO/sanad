import type { OffsetPaginationMeta } from '@sanad/shared';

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
