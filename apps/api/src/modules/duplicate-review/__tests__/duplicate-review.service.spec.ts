import { ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '../../../common/types/auth.types.js';
import type { AuditService } from '../../audit/audit.service.js';
import type { PrismaService } from '../../database/prisma.service.js';
import { DuplicateReviewService, orderPairIds } from '../duplicate-review.service.js';

const TEST_CTX: RequestContext = {
  requestId: 'unit-req-1',
  ipAddress: '127.0.0.1',
  userAgent: 'vitest',
};

const TEST_ACTOR = {
  id: '01950000-0000-7000-8000-000000000099',
  email: 'admin@sanad.local',
  fullName: 'مدير النظام',
  accountType: 'STAFF' as const,
  roles: ['super_admin'],
  permissions: ['beneficiaries:read', 'beneficiaries:write', 'beneficiaries:merge_review'],
  sessionVersion: 1,
};

function makeBeneficiaryRow(overrides: Record<string, unknown> = {}) {
  return {
    id: '01950000-0000-7000-8000-000000000001',
    fileNumber: 'BEN-2026-100001',
    fullNameRaw: 'أحمد محمد العلي',
    fullNameNormalized: 'احمد محمد العلي',
    fullNameFuzzyKey: 'احمد محمد العلي',
    dateOfBirth: new Date('1990-05-10T00:00:00.000Z'),
    nationalIdType: 'NATIONAL_ID' as const,
    nationalIdRaw: '100200300',
    nationalIdNormalized: '100200300',
    phoneRaw: '+963991112233',
    phoneNormalized: '963991112233',
    alternatePhoneRaw: null,
    alternatePhoneNormalized: null,
    governorate: 'دمشق',
    status: 'ACTIVE' as const,
    memberships: [],
    ...overrides,
  };
}

describe('DuplicateReviewService (Unit)', () => {
  it('orders candidate pair UUIDs canonically so A < B', () => {
    const first = '01950000-0000-7000-8000-00000000000b';
    const second = '01950000-0000-7000-8000-00000000000a';
    expect(orderPairIds(first, second)).toEqual([second, first]);
    expect(orderPairIds(second, first)).toEqual([second, first]);
  });

  it('uses atomic ON CONFLICT upsert that returns 0 when finalized decision blocks overwrite', async () => {
    const subject = makeBeneficiaryRow({
      id: '01950000-0000-7000-8000-000000000001',
    });
    const match = makeBeneficiaryRow({
      id: '01950000-0000-7000-8000-000000000002',
    });

    const upsertRawSpy = vi.fn().mockResolvedValue([]);

    const prismaMock = {
      beneficiary: {
        findUnique: vi.fn().mockResolvedValue(subject),
        findMany: vi.fn().mockResolvedValue([match]),
      },
      $queryRaw: upsertRawSpy,
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          $executeRaw: vi.fn().mockResolvedValue(0),
          $queryRaw: vi.fn().mockResolvedValue([{ id: match.id }]),
        }),
      ),
    } as unknown as PrismaService;

    const auditMock = { log: vi.fn().mockResolvedValue(undefined) } as unknown as AuditService;

    const service = new DuplicateReviewService(prismaMock, auditMock);
    const flagged = await service.scanForBeneficiary(subject.id, TEST_ACTOR, TEST_CTX);

    expect(flagged).toBe(0);
    expect(upsertRawSpy).toHaveBeenCalledTimes(1);
    const sqlText = (upsertRawSpy.mock.calls[0]?.[0] as TemplateStringsArray).join('?');
    expect(sqlText).toContain('ON CONFLICT');
    expect(sqlText).toContain("IN ('PENDING', 'DEFERRED')");
  });

  it('never modifies or deletes beneficiaries when confirming a duplicate review', async () => {
    const initialUpdatedAt = new Date('2026-12-26T01:00:00.000Z');
    const beneficiaryUpdateSpy = vi.fn();
    const beneficiaryDeleteSpy = vi.fn();
    const auditLogSpy = vi.fn().mockResolvedValue(undefined);
    const updateManySpy = vi.fn().mockResolvedValue({ count: 1 });

    const candidateRow = {
      id: '01950000-0000-7000-8000-0000000000aa',
      beneficiaryAId: '01950000-0000-7000-8000-000000000001',
      beneficiaryBId: '01950000-0000-7000-8000-000000000002',
      confidenceScore: 95,
      confidenceLevel: 'HIGH' as const,
      matchReasons: [
        { code: 'exact_national_id', labelAr: 'تطابق الهوية', weight: 65, detail: 'id' },
      ],
      status: 'CONFIRMED_DUPLICATE' as const,
      reviewNote: 'تم التأكد هاتفيًا من كونهما نفس الشخص.',
      reviewedAt: new Date('2026-12-26T01:00:05.000Z'),
      detectedAt: initialUpdatedAt,
      updatedAt: new Date('2026-12-26T01:00:05.000Z'),
      reviewedBy: { email: TEST_ACTOR.email },
      beneficiaryA: makeBeneficiaryRow({ id: '01950000-0000-7000-8000-000000000001' }),
      beneficiaryB: makeBeneficiaryRow({ id: '01950000-0000-7000-8000-000000000002' }),
    };

    const txFindUnique = vi
      .fn()
      .mockResolvedValueOnce({
        id: candidateRow.id,
        status: 'PENDING',
        updatedAt: initialUpdatedAt,
        beneficiaryAId: candidateRow.beneficiaryAId,
        beneficiaryBId: candidateRow.beneficiaryBId,
      })
      .mockResolvedValueOnce(candidateRow);

    const prismaMock = {
      beneficiary: {
        update: beneficiaryUpdateSpy,
        delete: beneficiaryDeleteSpy,
      },
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          duplicateCandidate: {
            findUnique: txFindUnique,
            updateMany: updateManySpy,
          },
        }),
      ),
    } as unknown as PrismaService;

    const auditMock = { log: auditLogSpy } as unknown as AuditService;

    const service = new DuplicateReviewService(prismaMock, auditMock);
    const result = await service.review(
      candidateRow.id,
      {
        decision: 'CONFIRMED_DUPLICATE',
        reviewNote: 'تم التأكد هاتفيًا من كونهما نفس الشخص.',
        expectedStatus: 'PENDING',
        expectedUpdatedAt: initialUpdatedAt.toISOString(),
      },
      TEST_ACTOR,
      TEST_CTX,
    );

    expect(result.autoActionAllowed).toBe(false);
    expect(result.status).toBe('CONFIRMED_DUPLICATE');
    expect(result.updatedAt).toBe(candidateRow.updatedAt.toISOString());
    expect(updateManySpy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: candidateRow.id,
          status: 'PENDING',
        }),
      }),
    );
    expect(beneficiaryUpdateSpy).not.toHaveBeenCalled();
    expect(beneficiaryDeleteSpy).not.toHaveBeenCalled();
    expect(auditLogSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'duplicate_candidate.reviewed',
        metadata: expect.objectContaining({
          previousStatus: 'PENDING',
          decision: 'CONFIRMED_DUPLICATE',
          autoActionTaken: false,
        }),
      }),
      expect.anything(),
    );
  });

  it('throws ConflictException without writing an audit entry when conditional update loses race', async () => {
    const initialUpdatedAt = new Date('2026-12-26T02:00:00.000Z');
    const auditLogSpy = vi.fn().mockResolvedValue(undefined);

    const prismaMock = {
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          duplicateCandidate: {
            findUnique: vi.fn().mockResolvedValue({
              id: 'cand-race',
              status: 'PENDING',
              updatedAt: initialUpdatedAt,
              beneficiaryAId: 'a',
              beneficiaryBId: 'b',
            }),
            updateMany: vi.fn().mockResolvedValue({ count: 0 }),
          },
        }),
      ),
    } as unknown as PrismaService;

    const service = new DuplicateReviewService(prismaMock, {
      log: auditLogSpy,
    } as unknown as AuditService);

    await expect(
      service.review(
        'cand-race',
        { decision: 'DISMISSED', reviewNote: 'قرار متأخر بعد مراجع آخر' },
        TEST_ACTOR,
        TEST_CTX,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(auditLogSpy).not.toHaveBeenCalled();
  });

  it('rejects overwriting a finalized decision when expectedStatus is omitted', async () => {
    const auditLogSpy = vi.fn().mockResolvedValue(undefined);
    const updateManySpy = vi.fn();

    const prismaMock = {
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          duplicateCandidate: {
            findUnique: vi.fn().mockResolvedValue({
              id: 'cand-final',
              status: 'DISMISSED',
              updatedAt: new Date('2026-12-26T02:00:00.000Z'),
              beneficiaryAId: 'a',
              beneficiaryBId: 'b',
            }),
            updateMany: updateManySpy,
          },
        }),
      ),
    } as unknown as PrismaService;

    const service = new DuplicateReviewService(prismaMock, {
      log: auditLogSpy,
    } as unknown as AuditService);

    await expect(
      service.review(
        'cand-final',
        { decision: 'CONFIRMED_DUPLICATE', reviewNote: 'محاولة تجاوز دون حالة متوقعة' },
        TEST_ACTOR,
        TEST_CTX,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(updateManySpy).not.toHaveBeenCalled();
    expect(auditLogSpy).not.toHaveBeenCalled();
  });
});
