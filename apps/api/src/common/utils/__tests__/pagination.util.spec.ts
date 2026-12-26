import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { decodeKeysetCursor, encodeKeysetCursor } from '../pagination.util.js';

describe('Keyset cursor pagination helpers', () => {
  it('round-trips valid createdAt + UUID cursor faithfully', () => {
    const now = new Date('2026-12-25T12:34:56.789Z');
    const id = '01936a48-7c1b-7c2f-b1f8-1234567890ab';
    const token = encodeKeysetCursor(now, id);
    const decoded = decodeKeysetCursor(token);
    expect(decoded.createdAt.toISOString()).toBe(now.toISOString());
    expect(decoded.id).toBe(id);
  });

  it('rejects malformed, tampered, or invalid-UUID cursors with 400', () => {
    expect(() => decodeKeysetCursor('not-valid-base64!!!')).toThrow(BadRequestException);
    const badUuid = Buffer.from(
      JSON.stringify({ c: '2026-12-25T00:00:00.000Z', i: 'not-a-uuid' }),
      'utf8',
    ).toString('base64url');
    expect(() => decodeKeysetCursor(badUuid)).toThrow(BadRequestException);
    const badDate = Buffer.from(
      JSON.stringify({ c: 'not-a-date', i: '01936a48-7c1b-7c2f-b1f8-1234567890ab' }),
      'utf8',
    ).toString('base64url');
    expect(() => decodeKeysetCursor(badDate)).toThrow(BadRequestException);
  });
});
