import { Injectable, NotFoundException } from '@nestjs/common';
import {
  evaluateDuplicatePair,
  type CursorPaginatedResponse,
  type DuplicateCandidateSummaryDto,
  type ListDuplicateCandidatesQuery,
  type MatchReason,
  type ReviewDuplicateCandidateInput,
} from '@sanad/shared';
import type { Prisma } from '../../generated/prisma/client.js';
import type { AuthenticatedUser, RequestContext } from '../../common/types/auth.types.js';
import { decodeKeysetCursor, encodeKeysetCursor } from '../../common/utils/pagination.util.js';
import { AuditService } from '../audit/audit.service.js';
import { PrismaService } from '../database/prisma.service.js';

const BENEFICIARY_PAIR_SELECT = {
  id: true,
  fileNumber: true,
  fullNameRaw: true,
  dateOfBirth: true,
  nationalIdType: true,
  nationalIdRaw: true,
  phoneRaw: true,
  governorate: true,
  status: true,
} satisfies Prisma.BeneficiarySelect;

const CANDIDATE_SELECT = {
  id: true,
  beneficiaryAId: true,
  beneficiaryBId: true,
  confidenceScore: true,
  confidenceLevel: true,
  matchReasons: true,
  status: true,
  reviewNote: true,
  reviewedAt: true,
  detectedAt: true,
  reviewedBy: { select: { email: true } },
  beneficiaryA: { select: BENEFICIARY_PAIR_SELECT },
  beneficiaryB: { select: BENEFICIARY_PAIR_SELECT },
} satisfies Prisma.DuplicateCandidateSelect;

const MAX_PREFILTER_CANDIDATES = 50;

export function orderPairIds(firstId: string, secondId: string): [string, string] {
  return firstId < secondId ? [firstId, secondId] : [secondId, firstId];
}

@Injectable()
export class DuplicateReviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  /**
   * Runs bounded, indexed candidate screening in PostgreSQL (never loads all beneficiaries).
   * Persists advisory duplicate candidates ONLY — NEVER merges, deletes, or rejects records.
   */
  async scanForBeneficiary(
    beneficiaryId: string,
    actor: AuthenticatedUser | null,
    ctx: RequestContext,
  ): Promise<number> {
    const subject = await this.prisma.beneficiary.findUnique({
      where: { id: beneficiaryId },
      select: {
        id: true,
        fullNameNormalized: true,
        fullNameFuzzyKey: true,
        dateOfBirth: true,
        nationalIdType: true,
        nationalIdNormalized: true,
        phoneNormalized: true,
        alternatePhoneNormalized: true,
        governorate: true,
        memberships: { select: { familyId: true } },
      },
    });
    if (!subject) {
      throw new NotFoundException('المستفيد غير موجود.');
    }

    const phones = [subject.phoneNormalized, subject.alternatePhoneNormalized].filter(
      (p): p is string => Boolean(p),
    );
    const matchedIds = await this.prisma.$transaction(async (tx) => {
      // Lower threshold locally for candidate prefiltering using GIN pg_trgm indexes.
      await tx.$executeRaw`SET LOCAL pg_trgm.similarity_threshold = 0.35`;
      const rows = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id"
        FROM "beneficiaries"
        WHERE "id" <> ${subject.id}::uuid
          AND (
            (${subject.nationalIdNormalized}::text IS NOT NULL AND "national_id_normalized" = ${subject.nationalIdNormalized})
            OR (array_length(${phones}::text[], 1) > 0 AND ("phone_normalized" = ANY(${phones}::text[]) OR "alternate_phone_normalized" = ANY(${phones}::text[])))
            OR (${subject.dateOfBirth}::date IS NOT NULL AND "date_of_birth" = ${subject.dateOfBirth}::date)
            OR "full_name_normalized" % ${subject.fullNameNormalized}
            OR "full_name_fuzzy_key" % ${subject.fullNameFuzzyKey}
          )
        ORDER BY "created_at" DESC
        LIMIT ${MAX_PREFILTER_CANDIDATES}::int
      `;
      return rows.map((r) => r.id);
    });

    if (matchedIds.length === 0) return 0;

    const candidates = await this.prisma.beneficiary.findMany({
      where: { id: { in: matchedIds } },
      select: {
        id: true,
        fullNameNormalized: true,
        fullNameFuzzyKey: true,
        dateOfBirth: true,
        nationalIdType: true,
        nationalIdNormalized: true,
        phoneNormalized: true,
        alternatePhoneNormalized: true,
        governorate: true,
        memberships: { select: { familyId: true } },
      },
    });

    const subjectInput = {
      id: subject.id,
      fullNameNormalized: subject.fullNameNormalized,
      fullNameFuzzyKey: subject.fullNameFuzzyKey,
      dateOfBirth: subject.dateOfBirth ? subject.dateOfBirth.toISOString().slice(0, 10) : null,
      nationalIdType: subject.nationalIdType,
      nationalIdNormalized: subject.nationalIdNormalized,
      phoneNormalized: subject.phoneNormalized,
      alternatePhoneNormalized: subject.alternatePhoneNormalized,
      governorate: subject.governorate,
      familyIds: subject.memberships.map((m) => m.familyId),
    };

    let flaggedCount = 0;

    for (const candidate of candidates) {
      const evaluation = evaluateDuplicatePair(subjectInput, {
        id: candidate.id,
        fullNameNormalized: candidate.fullNameNormalized,
        fullNameFuzzyKey: candidate.fullNameFuzzyKey,
        dateOfBirth: candidate.dateOfBirth
          ? candidate.dateOfBirth.toISOString().slice(0, 10)
          : null,
        nationalIdType: candidate.nationalIdType,
        nationalIdNormalized: candidate.nationalIdNormalized,
        phoneNormalized: candidate.phoneNormalized,
        alternatePhoneNormalized: candidate.alternatePhoneNormalized,
        governorate: candidate.governorate,
        familyIds: candidate.memberships.map((m) => m.familyId),
      });

      if (!evaluation.shouldFlag) continue;

      const [aId, bId] = orderPairIds(subject.id, candidate.id);
      const existing = await this.prisma.duplicateCandidate.findUnique({
        where: { beneficiaryAId_beneficiaryBId: { beneficiaryAId: aId, beneficiaryBId: bId } },
        select: { id: true, status: true },
      });

      if (!existing) {
        await this.prisma.duplicateCandidate.create({
          data: {
            beneficiaryAId: aId,
            beneficiaryBId: bId,
            confidenceScore: evaluation.score,
            confidenceLevel: evaluation.level,
            matchReasons: evaluation.reasons as unknown as Prisma.InputJsonValue,
            status: 'PENDING',
          },
        });
        flaggedCount++;
      } else if (existing.status === 'PENDING' || existing.status === 'DEFERRED') {
        // Refresh signals without ever overwriting finalized human decisions.
        await this.prisma.duplicateCandidate.update({
          where: { id: existing.id },
          data: {
            confidenceScore: evaluation.score,
            confidenceLevel: evaluation.level,
            matchReasons: evaluation.reasons as unknown as Prisma.InputJsonValue,
          },
        });
        flaggedCount++;
      }
    }

    if (actor) {
      await this.auditService.log({
        actorUserId: actor.id,
        action: 'duplicate_candidate.scanned',
        entityType: 'beneficiary',
        entityId: beneficiaryId,
        requestId: ctx.requestId,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
        metadata: { candidatesFlagged: flaggedCount, prefilteredCount: matchedIds.length },
      });
    }

    return flaggedCount;
  }

  async list(
    query: ListDuplicateCandidatesQuery,
  ): Promise<CursorPaginatedResponse<DuplicateCandidateSummaryDto>> {
    const andFilters: Prisma.DuplicateCandidateWhereInput[] = [];
    if (query.status) {
      andFilters.push({ status: query.status });
    }
    if (query.confidenceLevel) {
      andFilters.push({ confidenceLevel: query.confidenceLevel });
    }
    if (query.beneficiaryId) {
      andFilters.push({
        OR: [{ beneficiaryAId: query.beneficiaryId }, { beneficiaryBId: query.beneficiaryId }],
      });
    }
    if (query.cursor) {
      const decoded = decodeKeysetCursor(query.cursor);
      andFilters.push({
        OR: [
          { detectedAt: { lt: decoded.createdAt } },
          { detectedAt: decoded.createdAt, id: { lt: decoded.id } },
        ],
      });
    }

    const rows = await this.prisma.duplicateCandidate.findMany({
      where: andFilters.length > 0 ? { AND: andFilters } : undefined,
      take: query.limit + 1,
      orderBy: [{ detectedAt: 'desc' }, { id: 'desc' }],
      select: CANDIDATE_SELECT,
    });

    const hasMore = rows.length > query.limit;
    const pageRows = hasMore ? rows.slice(0, query.limit) : rows;
    const last = pageRows[pageRows.length - 1];

    return {
      data: pageRows.map(mapCandidate),
      meta: {
        limit: query.limit,
        hasMore,
        nextCursor: hasMore && last ? encodeKeysetCursor(last.detectedAt, last.id) : null,
      },
    };
  }

  async findById(id: string): Promise<DuplicateCandidateSummaryDto> {
    const row = await this.prisma.duplicateCandidate.findUnique({
      where: { id },
      select: CANDIDATE_SELECT,
    });
    if (!row) {
      throw new NotFoundException('سجل الاشتباه بالتكرار غير موجود.');
    }
    return mapCandidate(row);
  }

  async findForBeneficiary(beneficiaryId: string): Promise<DuplicateCandidateSummaryDto[]> {
    const rows = await this.prisma.duplicateCandidate.findMany({
      where: {
        OR: [{ beneficiaryAId: beneficiaryId }, { beneficiaryBId: beneficiaryId }],
      },
      orderBy: [{ confidenceScore: 'desc' }, { detectedAt: 'desc' }],
      take: 25,
      select: CANDIDATE_SELECT,
    });
    return rows.map(mapCandidate);
  }

  /**
   * Explicit human decision ONLY. Never merges, deletes, or archives either beneficiary.
   */
  async review(
    id: string,
    input: ReviewDuplicateCandidateInput,
    actor: AuthenticatedUser,
    ctx: RequestContext,
  ): Promise<DuplicateCandidateSummaryDto> {
    const existing = await this.prisma.duplicateCandidate.findUnique({
      where: { id },
      select: { id: true, status: true, beneficiaryAId: true, beneficiaryBId: true },
    });
    if (!existing) {
      throw new NotFoundException('سجل الاشتباه بالتكرار غير موجود.');
    }

    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.duplicateCandidate.update({
        where: { id },
        data: {
          status: input.decision,
          reviewNote: input.reviewNote ?? null,
          reviewedById: actor.id,
          reviewedAt: now,
        },
        select: CANDIDATE_SELECT,
      });

      await this.auditService.log(
        {
          actorUserId: actor.id,
          action: 'duplicate_candidate.reviewed',
          entityType: 'duplicate_candidate',
          entityId: id,
          requestId: ctx.requestId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: {
            previousStatus: existing.status,
            decision: input.decision,
            beneficiaryAId: existing.beneficiaryAId,
            beneficiaryBId: existing.beneficiaryBId,
            reviewNote: input.reviewNote ?? null,
            autoActionTaken: false,
          },
        },
        tx,
      );

      return row;
    });

    return mapCandidate(updated);
  }
}

function mapCandidate(row: {
  id: string;
  beneficiaryAId: string;
  beneficiaryBId: string;
  confidenceScore: number;
  confidenceLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  matchReasons: Prisma.JsonValue;
  status: 'PENDING' | 'CONFIRMED_DUPLICATE' | 'DISMISSED' | 'DEFERRED';
  reviewNote: string | null;
  reviewedAt: Date | null;
  detectedAt: Date;
  reviewedBy: { email: string } | null;
  beneficiaryA: {
    id: string;
    fileNumber: string;
    fullNameRaw: string;
    dateOfBirth: Date | null;
    nationalIdType: 'NATIONAL_ID' | 'PASSPORT' | 'REFUGEE_CARD' | 'CIVIL_REGISTRY' | 'OTHER' | null;
    nationalIdRaw: string | null;
    phoneRaw: string | null;
    governorate: string | null;
    status: 'ACTIVE' | 'ARCHIVED';
  };
  beneficiaryB: {
    id: string;
    fileNumber: string;
    fullNameRaw: string;
    dateOfBirth: Date | null;
    nationalIdType: 'NATIONAL_ID' | 'PASSPORT' | 'REFUGEE_CARD' | 'CIVIL_REGISTRY' | 'OTHER' | null;
    nationalIdRaw: string | null;
    phoneRaw: string | null;
    governorate: string | null;
    status: 'ACTIVE' | 'ARCHIVED';
  };
}): DuplicateCandidateSummaryDto {
  return {
    id: row.id,
    beneficiaryAId: row.beneficiaryAId,
    beneficiaryBId: row.beneficiaryBId,
    beneficiaryA: {
      ...row.beneficiaryA,
      dateOfBirth: row.beneficiaryA.dateOfBirth
        ? row.beneficiaryA.dateOfBirth.toISOString().slice(0, 10)
        : null,
    },
    beneficiaryB: {
      ...row.beneficiaryB,
      dateOfBirth: row.beneficiaryB.dateOfBirth
        ? row.beneficiaryB.dateOfBirth.toISOString().slice(0, 10)
        : null,
    },
    confidenceScore: row.confidenceScore,
    confidenceLevel: row.confidenceLevel,
    matchReasons: Array.isArray(row.matchReasons)
      ? (row.matchReasons as unknown as MatchReason[])
      : [],
    status: row.status,
    reviewNote: row.reviewNote,
    reviewedByEmail: row.reviewedBy?.email ?? null,
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
    detectedAt: row.detectedAt.toISOString(),
    autoActionAllowed: false,
  };
}
