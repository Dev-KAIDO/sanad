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

  it('preserves finalized DISMISSED and CONFIRMED_DUPLICATE decisions during rescan', async () => {
    const subject = makeBeneficiaryRow({
      id: '01950000-0000-7000-8000-000000000001',
    });
    const match = makeBeneficiaryRow({
      id: '01950000-0000-7000-8000-000000000002',
    });

    const updateSpy = vi.fn();
    const createSpy = vi.fn();

    const prismaMock = {
      beneficiary: {
        findUnique: vi.fn().mockResolvedValue(subject),
        findMany: vi.fn().mockResolvedValue([match]),
      },
      duplicateCandidate: {
        findUnique: vi.fn().mockResolvedValue({ id: 'cand-1', status: 'DISMISSED' }),
        update: updateSpy,
        create: createSpy,
      },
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
    expect(updateSpy).not.toHaveBeenCalled();
    expect(createSpy).not.toHaveBeenCalled();
  });

  it('never modifies or deletes beneficiaries when confirming a duplicate review', async () => {
    const beneficiaryUpdateSpy = vi.fn();
    const beneficiaryDeleteSpy = vi.fn();
    const auditLogSpy = vi.fn().mockResolvedValue(undefined);

    const candidateRow = {
      id: '01950000-0000-7000-8000-0000000000aa',
      beneficiaryAId: '01950000-0000-7000-8000-000000000001',
      beneficiaryBId: '01950000-0000-7000-8000-000000000002',
      confidenceScore: 95,
      confidenceLevel: 'HIGH' as const,
      matchReasons: [
        { code: 'EXACT_NATIONAL_ID', labelAr: 'تطابق الهوية', weight: 60, detail: 'id' },
      ],
      status: 'CONFIRMED_DUPLICATE' as const,
      reviewNote: 'تم التأكد هاتفيًا من كونهما نفس الشخص.',
      reviewedAt: new Date(),
      detectedAt: new Date(),
      reviewedBy: { email: TEST_ACTOR.email },
      beneficiaryA: makeBeneficiaryRow({ id: '01950000-0000-7000-8000-000000000001' }),
      beneficiaryB: makeBeneficiaryRow({ id: '01950000-0000-7000-8000-000000000002' }),
    };

    const prismaMock = {
      duplicateCandidate: {
        findUnique: vi.fn().mockResolvedValue({
          id: candidateRow.id,
          status: 'PENDING',
          beneficiaryAId: candidateRow.beneficiaryAId,
          beneficiaryBId: candidateRow.beneficiaryBId,
        }),
      },
      beneficiary: {
        update: beneficiaryUpdateSpy,
        delete: beneficiaryDeleteSpy,
      },
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          duplicateCandidate: {
            update: vi.fn().mockResolvedValue(candidateRow),
          },
        }),
      ),
    } as unknown as PrismaService;

    const auditMock = { log: auditLogSpy } as unknown as AuditService;

    const service = new DuplicateReviewService(prismaMock, auditMock);
    const result = await service.review(
      candidateRow.id,
      { decision: 'CONFIRMED_DUPLICATE', reviewNote: 'تم التأكد هاتفيًا من كونهما نفس الشخص.' },
      TEST_ACTOR,
      TEST_CTX,
    );

    expect(result.autoActionAllowed).toBe(false);
    expect(result.status).toBe('CONFIRMED_DUPLICATE');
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
});
