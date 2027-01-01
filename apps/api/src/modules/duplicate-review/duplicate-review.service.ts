import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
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
  updatedAt: true,
  reviewedBy: { select: { email: true } },
  beneficiaryA: { select: BENEFICIARY_PAIR_SELECT },
  beneficiaryB: { select: BENEFICIARY_PAIR_SELECT },
} satisfies Prisma.DuplicateCandidateSelect;

const MAX_PREFILTER_CANDIDATES = 50;
const MAX_BRANCH_ID_MATCHES = 50;
const MAX_BRANCH_PHONE_MATCHES = 50;
const MAX_BRANCH_NAME_MATCHES = 100;
const MAX_BRANCH_DOB_MATCHES = 50;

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
    const hasNameNorm = subject.fullNameNormalized.length > 0;
    const hasNameFuzzy = subject.fullNameFuzzyKey.length > 0;

    /**
     * Bounded, index-aware tiered candidate prefilter (UNION of per-index branches, max 350 unique
     * rows entering final ranking, max 50 returned):
     *   1. Exact national_id_normalized (idx_beneficiaries_national_id_norm) — always prioritized.
     *   2. Exact phone_normalized / alternate_phone_normalized (partial B-tree indexes).
     *   3. Normalized & fuzzy Arabic name trigram matches (GIN pg_trgm indexes, ordered by similarity).
     *   4. Exact date_of_birth (idx_beneficiaries_dob, ordered by name similarity).
     * Final ranking orders by signal strength (ID > phone > combined DOB+name > name similarity),
     * using created_at DESC, id DESC strictly as a deterministic tie-breaker.
     *
     * Tradeoff: If a placeholder DOB (e.g. 1990-01-01) is shared by hundreds of thousands of rows,
     * ranking the DOB branch by similarity() will scan those rows until a composite/frequency guard
     * is added during million-row staging benchmarks. Similarly, each branch is capped (50–100 rows)
     * so extreme fan-out values (e.g. a shared office phone on >50 records) cannot stall scanning.
     */
    const matchedIds = await this.prisma.$transaction(async (tx) => {
      // Lower threshold locally for candidate prefiltering using GIN pg_trgm indexes.
      await tx.$executeRaw`SET LOCAL pg_trgm.similarity_threshold = 0.35`;
      const rows = await tx.$queryRaw<{ id: string }[]>`
        WITH candidate_pool AS (
          (
            SELECT "id"
            FROM "beneficiaries"
            WHERE "id" <> ${subject.id}::uuid
              AND ${subject.nationalIdNormalized}::text IS NOT NULL
              AND "national_id_normalized" = ${subject.nationalIdNormalized}
            ORDER BY "created_at" DESC, "id" DESC
            LIMIT ${MAX_BRANCH_ID_MATCHES}::int
          )
          UNION
          (
            SELECT "id"
            FROM "beneficiaries"
            WHERE "id" <> ${subject.id}::uuid
              AND cardinality(${phones}::text[]) > 0
              AND (
                "phone_normalized" = ANY(${phones}::text[])
                OR "alternate_phone_normalized" = ANY(${phones}::text[])
              )
            ORDER BY "created_at" DESC, "id" DESC
            LIMIT ${MAX_BRANCH_PHONE_MATCHES}::int
          )
          UNION
          (
            SELECT "id"
            FROM "beneficiaries"
            WHERE "id" <> ${subject.id}::uuid
              AND ${hasNameNorm}::boolean
              AND "full_name_normalized" % ${subject.fullNameNormalized}
            ORDER BY similarity("full_name_normalized", ${subject.fullNameNormalized}) DESC,
                     "created_at" DESC,
                     "id" DESC
            LIMIT ${MAX_BRANCH_NAME_MATCHES}::int
          )
          UNION
          (
            SELECT "id"
            FROM "beneficiaries"
            WHERE "id" <> ${subject.id}::uuid
              AND ${hasNameFuzzy}::boolean
              AND "full_name_fuzzy_key" % ${subject.fullNameFuzzyKey}
            ORDER BY similarity("full_name_fuzzy_key", ${subject.fullNameFuzzyKey}) DESC,
                     "created_at" DESC,
                     "id" DESC
            LIMIT ${MAX_BRANCH_NAME_MATCHES}::int
          )
          UNION
          (
            SELECT "id"
            FROM "beneficiaries"
            WHERE "id" <> ${subject.id}::uuid
              AND ${subject.dateOfBirth}::date IS NOT NULL
              AND "date_of_birth" = ${subject.dateOfBirth}::date
            ORDER BY GREATEST(
                       similarity("full_name_normalized", ${subject.fullNameNormalized}),
                       similarity("full_name_fuzzy_key", ${subject.fullNameFuzzyKey})
                     ) DESC,
                     "created_at" DESC,
                     "id" DESC
            LIMIT ${MAX_BRANCH_DOB_MATCHES}::int
          )
        ),
        ranked AS (
          SELECT
            b."id",
            CASE
              WHEN ${subject.nationalIdNormalized}::text IS NOT NULL
                AND b."national_id_normalized" = ${subject.nationalIdNormalized}
              THEN 1 ELSE 0
            END AS id_match,
            CASE
              WHEN cardinality(${phones}::text[]) > 0
                AND (
                  b."phone_normalized" = ANY(${phones}::text[])
                  OR b."alternate_phone_normalized" = ANY(${phones}::text[])
                )
              THEN 1 ELSE 0
            END AS phone_match,
            CASE
              WHEN ${subject.dateOfBirth}::date IS NOT NULL
                AND b."date_of_birth" = ${subject.dateOfBirth}::date
              THEN 1 ELSE 0
            END AS dob_match,
            GREATEST(
              CASE WHEN ${hasNameNorm}::boolean THEN similarity(b."full_name_normalized", ${subject.fullNameNormalized}) ELSE 0 END,
              CASE WHEN ${hasNameFuzzy}::boolean THEN similarity(b."full_name_fuzzy_key", ${subject.fullNameFuzzyKey}) ELSE 0 END
            ) AS name_sim,
            b."created_at"
          FROM candidate_pool cp
          INNER JOIN "beneficiaries" b ON b."id" = cp."id"
        )
        SELECT "id"
        FROM ranked
        ORDER BY
          id_match DESC,
          phone_match DESC,
          (id_match * 100 + phone_match * 60 + dob_match * 20 + name_sim * 50) DESC,
          name_sim DESC,
          "created_at" DESC,
          "id" DESC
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
      // Atomic upsert respecting uq_duplicate_candidates_pair:
      // - Avoids P2002 race errors under concurrent scans.
      // - Never touches finalized human decisions (CONFIRMED_DUPLICATE / DISMISSED).
      // - Avoids bumping updated_at when score, level, and match_reasons are unchanged.
      const changed = await this.prisma.$queryRaw<{ id: string }[]>`
        INSERT INTO "duplicate_candidates" (
          "beneficiary_a_id",
          "beneficiary_b_id",
          "confidence_score",
          "confidence_level",
          "match_reasons",
          "status",
          "detected_at",
          "updated_at"
        )
        VALUES (
          ${aId}::uuid,
          ${bId}::uuid,
          ${evaluation.score}::int,
          ${evaluation.level}::"duplicate_confidence_level",
          ${JSON.stringify(evaluation.reasons)}::jsonb,
          'PENDING'::"duplicate_review_status",
          CURRENT_TIMESTAMP,
          CURRENT_TIMESTAMP
        )
        ON CONFLICT ("beneficiary_a_id", "beneficiary_b_id") DO UPDATE
        SET
          "confidence_score" = EXCLUDED."confidence_score",
          "confidence_level" = EXCLUDED."confidence_level",
          "match_reasons" = EXCLUDED."match_reasons",
          "updated_at" = CURRENT_TIMESTAMP
        WHERE "duplicate_candidates"."status" IN ('PENDING', 'DEFERRED')
          AND (
            "duplicate_candidates"."confidence_score" IS DISTINCT FROM EXCLUDED."confidence_score"
            OR "duplicate_candidates"."confidence_level" IS DISTINCT FROM EXCLUDED."confidence_level"
            OR "duplicate_candidates"."match_reasons" IS DISTINCT FROM EXCLUDED."match_reasons"
          )
        RETURNING "id"
      `;
      if (changed.length > 0) {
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
   * Uses a conditional atomic update inside a transaction so concurrent reviewers cannot
   * silently overwrite each other's decisions.
   */
  async review(
    id: string,
    input: ReviewDuplicateCandidateInput,
    actor: AuthenticatedUser,
    ctx: RequestContext,
  ): Promise<DuplicateCandidateSummaryDto> {
    const conflictMessage =
      'تمت مراجعة حالة الاشتباه أو تعديلها من قِبَل مراجع آخر؛ يُرجى تحديث القائمة وإعادة المحاولة.';

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.duplicateCandidate.findUnique({
        where: { id },
        select: {
          id: true,
          status: true,
          updatedAt: true,
          beneficiaryAId: true,
          beneficiaryBId: true,
        },
      });
      if (!existing) {
        throw new NotFoundException('سجل الاشتباه بالتكرار غير موجود.');
      }

      const isFinalized =
        existing.status === 'CONFIRMED_DUPLICATE' || existing.status === 'DISMISSED';
      if (!input.expectedStatus && isFinalized) {
        throw new ConflictException(
          'تم حسم حالة الاشتباه هذه مسبقًا. يُرجى تحديث الصفحة وإرسال الحالة والتوقيت الحاليين لتعديل القرار صراحةً.',
        );
      }
      if (input.expectedStatus && existing.status !== input.expectedStatus) {
        throw new ConflictException(conflictMessage);
      }

      const expectedStatus = input.expectedStatus ?? existing.status;
      const expectedMs = input.expectedUpdatedAt
        ? new Date(input.expectedUpdatedAt).getTime()
        : existing.updatedAt.getTime();

      if (
        input.expectedUpdatedAt &&
        (existing.updatedAt.getTime() < expectedMs ||
          existing.updatedAt.getTime() >= expectedMs + 1)
      ) {
        throw new ConflictException(conflictMessage);
      }

      // Strictly advance updatedAt by at least 1 ms so concurrent updates within the same tick
      // cannot pass the same expectedUpdatedAt precondition.
      const nextNow = new Date(Math.max(Date.now(), existing.updatedAt.getTime() + 1));

      const res = await tx.duplicateCandidate.updateMany({
        where: {
          id,
          status: expectedStatus,
          updatedAt: {
            gte: new Date(expectedMs),
            lt: new Date(expectedMs + 1),
          },
        },
        data: {
          status: input.decision,
          reviewNote: input.reviewNote ?? null,
          reviewedById: actor.id,
          reviewedAt: nextNow,
          updatedAt: nextNow,
        },
      });

      if (res.count === 0) {
        throw new ConflictException(conflictMessage);
      }

      const row = await tx.duplicateCandidate.findUnique({
        where: { id },
        select: CANDIDATE_SELECT,
      });
      if (!row) {
        throw new NotFoundException('سجل الاشتباه بالتكرار غير موجود.');
      }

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
  updatedAt: Date;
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
    updatedAt: row.updatedAt.toISOString(),
    autoActionAllowed: false,
  };
}
