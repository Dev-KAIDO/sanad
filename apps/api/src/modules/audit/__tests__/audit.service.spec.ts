import { describe, expect, it } from 'vitest';
import { sanitizeAuditMetadata } from '../audit.service.js';

describe('sanitizeAuditMetadata', () => {
  it('redacts sensitive credential keys recursively while preserving non-sensitive context', () => {
    const cleaned = sanitizeAuditMetadata({
      email: 'staff@sanad.local',
      password: 'PlainPassword123',
      nested: {
        refreshToken: 'secret-token',
        role: 'auditor',
        apiKey: 'sk-12345',
      },
      headers: {
        authorization: 'Bearer abc',
        cookie: 'sanad_refresh_token=xyz',
      },
    });

    expect(cleaned).toEqual({
      email: 'staff@sanad.local',
      password: '[REDACTED]',
      nested: {
        refreshToken: '[REDACTED]',
        role: 'auditor',
        apiKey: '[REDACTED]',
      },
      headers: {
        authorization: '[REDACTED]',
        cookie: '[REDACTED]',
      },
    });
  });

  it('truncates oversized strings', () => {
    const cleaned = sanitizeAuditMetadata({ note: 'a'.repeat(800) }) as { note: string };
    expect(cleaned.note.length).toBeLessThanOrEqual(501);
  });
});
