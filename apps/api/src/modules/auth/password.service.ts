import { Injectable } from '@nestjs/common';
import argon2 from 'argon2';
import crypto from 'node:crypto';

const ARGON2_OPTIONS: argon2.HashOptions = {
  type: argon2.argon2id,
  memoryCost: 65536, // 64 MiB
  timeCost: 3,
  parallelism: 1,
};

@Injectable()
export class PasswordService {
  private dummyHashPromise: Promise<string> | null = null;

  hashPassword(plain: string): Promise<string> {
    return argon2.hash(plain, ARGON2_OPTIONS);
  }

  async verifyPassword(hash: string, plain: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, plain);
    } catch {
      return false;
    }
  }

  /**
   * Executes a dummy Argon2id verification on unknown-email logins to narrow
   * timing differences used for user enumeration.
   */
  async burnDummyVerify(plain: string): Promise<void> {
    if (!this.dummyHashPromise) {
      this.dummyHashPromise = argon2.hash(
        crypto.randomBytes(32).toString('base64url'),
        ARGON2_OPTIONS,
      );
    }
    const dummyHash = await this.dummyHashPromise;
    await this.verifyPassword(dummyHash, plain);
  }

  generateOpaqueToken(): string {
    return crypto.randomBytes(32).toString('base64url');
  }

  hashToken(rawToken: string): string {
    return crypto.createHash('sha256').update(rawToken).digest('hex');
  }
}
