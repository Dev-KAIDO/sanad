import { BadRequestException } from '@nestjs/common';
import { CreateUserSchema } from '@sanad/shared';
import { describe, expect, it } from 'vitest';
import { ZodValidationPipe } from '../zod-validation.pipe.js';

describe('ZodValidationPipe (strict boundary validation)', () => {
  const pipe = new ZodValidationPipe(CreateUserSchema);

  it('rejects unknown extra fields to prevent mass assignment', () => {
    expect(() =>
      pipe.transform(
        {
          email: 'user@sanad.local',
          fullName: 'Test User',
          password: 'ValidPassword123',
          roleIds: ['01936a48-7c1b-7c2f-b1f8-1234567890ab'],
          isAdminOverride: true,
        },
        { type: 'body' },
      ),
    ).toThrow(BadRequestException);
  });

  it('rejects weak passwords violating policy', () => {
    expect(() =>
      pipe.transform(
        {
          email: 'user@sanad.local',
          fullName: 'Test User',
          password: 'weak',
          roleIds: ['01936a48-7c1b-7c2f-b1f8-1234567890ab'],
        },
        { type: 'body' },
      ),
    ).toThrow(BadRequestException);
  });
});
