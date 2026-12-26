import type { DuplicateConfidenceLevel, DuplicateReviewStatus, RecordStatus } from '@sanad/shared';
import type { z } from 'zod';
import type { BadgeTone } from '../components/ui';
import { ApiError } from './api-client';

export function statusBadgeTone(status: RecordStatus): BadgeTone {
  return status === 'ACTIVE' ? 'success' : 'neutral';
}

export function confidenceBadgeTone(level: DuplicateConfidenceLevel): BadgeTone {
  if (level === 'HIGH') return 'danger';
  if (level === 'MEDIUM') return 'warning';
  return 'neutral';
}

export function reviewStatusBadgeTone(status: DuplicateReviewStatus): BadgeTone {
  switch (status) {
    case 'CONFIRMED_DUPLICATE':
      return 'danger';
    case 'DISMISSED':
      return 'success';
    case 'DEFERRED':
      return 'info';
    default:
      return 'warning';
  }
}

export function extractZodFieldErrors(error: z.ZodError): Record<string, string> {
  const next: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? 'form');
    if (!next[key]) next[key] = issue.message;
  }
  return next;
}

export function extractApiError(
  err: unknown,
  fallback: string,
): {
  message: string;
  fieldErrors: Record<string, string>;
} {
  if (err instanceof ApiError) {
    const fieldErrors: Record<string, string> = {};
    if (err.fieldErrors) {
      for (const [key, msgs] of Object.entries(err.fieldErrors)) {
        if (msgs[0]) fieldErrors[key] = msgs[0];
      }
    }
    return { message: err.detail, fieldErrors };
  }
  return { message: fallback, fieldErrors: {} };
}

export function emptyToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function formatIsoDateAr(isoDate: string | null | undefined): string {
  if (!isoDate) return '—';
  const date = new Date(isoDate.length === 10 ? `${isoDate}T00:00:00.000Z` : isoDate);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('ar', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}
