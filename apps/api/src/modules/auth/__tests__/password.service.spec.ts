import { describe, expect, it } from 'vitest';
import { PasswordService } from '../password.service.js';

describe('PasswordService (Argon2id + opaque token hashing)', () => {
  const service = new PasswordService();

  it('hashes passwords with Argon2id and verifies accurately', async () => {
    const hash = await service.hashPassword('StrongPass123!');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(await service.verifyPassword(hash, 'StrongPass123!')).toBe(true);
    expect(await service.verifyPassword(hash, 'WrongPass123!')).toBe(false);
  });

  it('generates high-entropy opaque tokens and deterministic SHA-256 hashes', () => {
    const tokenA = service.generateOpaqueToken();
    const tokenB = service.generateOpaqueToken();
    expect(tokenA).not.toBe(tokenB);
    expect(tokenA.length).toBeGreaterThanOrEqual(40);
    expect(service.hashToken(tokenA)).toMatch(/^[a-f0-9]{64}$/);
    expect(service.hashToken(tokenA)).toBe(service.hashToken(tokenA));
  });
});
