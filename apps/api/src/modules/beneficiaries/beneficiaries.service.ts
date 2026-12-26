import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  normalizeArabicFuzzyKey,
  normalizeArabicName,
  normalizeIdentifier,
  normalizePhone,
  type ArchiveRecordInput,
  type BeneficiaryDetailDto,
  type BeneficiarySummaryDto,
  type CreateBeneficiaryInput,
  type CreateBeneficiaryResponseDto,
  type CursorPaginatedResponse,
  type ListBeneficiariesQuery,
  type Phase2OverviewCountsDto,
  type UpdateBeneficiaryInput,
} from '@sanad/shared';
import type { Prisma } from '../../generated/prisma/client.js';
import type { AuthenticatedUser, RequestContext } from '../../common/types/auth.types.js';
import { decodeKeysetCursor, encodeKeysetCursor } from '../../common/utils/pagination.util.js';
import { AuditService } from '../audit/audit.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { DuplicateReviewService } from '../duplicate-review/duplicate-review.service.js';

const BENEFICIARY_SUMMARY_SELECT = {
  id: true,
  fileNumber: true,
  fullNameRaw: true,
  gender: true,
  dateOfBirth: true,
  nationalIdType: true,
  nationalIdRaw: true,
  phoneRaw: true,
  governorate: true,
  district: true,
  status: true,
  version: true,
  createdAt: true,
  updatedAt: true,
  memberships: {
    where: { isCurrent: true },
    take: 1,
    select: {
      relationshipType: true,
      family: {
        select: { id: true, familyCode: true, familyName: true },
      },
    },
  },
} satisfies Prisma.BeneficiarySelect;

const BENEFICIARY_DETAIL_SELECT = {
  ...BENEFICIARY_SUMMARY_SELECT,
  firstName: true,
  fatherName: true,
  grandfatherName: true,
  familyName: true,
  fullNameNormalized: true,
  fullNameFuzzyKey: true,
  alternatePhoneRaw: true,
  addressLine: true,
  notes: true,
  archivedAt: true,
  archiveReason: true,
  memberships: {
    orderBy: [{ isCurrent: 'desc' }, { joinedAt: 'desc' }],
    select: {
      id: true,
      familyId: true,
      beneficiaryId: true,
      relationshipType: true,
      isCurrent: true,
      joinedAt: true,
      leftAt: true,
      leaveReason: true,
      family: { select: { familyCode: true, familyName: true } },
    },
  },
} satisfies Prisma.BeneficiarySelect;

function buildFullNameRaw(parts: {
  firstName: string;
  fatherName: string;
  grandfatherName?: string | null;
  familyName: string;
}): string {
  return [parts.firstName, parts.fatherName, parts.grandfatherName, parts.familyName]
    .map((p) => (p ?? '').trim())
    .filter(Boolean)
    .join(' ');
}

function emptyToNull(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

@Injectable()
export class BeneficiariesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly duplicateReview: DuplicateReviewService,
  ) {}

  async overviewCounts(): Promise<Phase2OverviewCountsDto> {
    const [activeBeneficiaries, activeFamilies, pendingDuplicateCandidates] = await Promise.all([
      this.prisma.beneficiary.count({ where: { status: 'ACTIVE' } }),
      this.prisma.family.count({ where: { status: 'ACTIVE' } }),
      this.prisma.duplicateCandidate.count({ where: { status: 'PENDING' } }),
    ]);
    return { activeBeneficiaries, activeFamilies, pendingDuplicateCandidates };
  }

  async list(
    query: ListBeneficiariesQuery,
  ): Promise<CursorPaginatedResponse<BeneficiarySummaryDto>> {
    const andFilters: Prisma.BeneficiaryWhereInput[] = [];
    if (query.status) {
      andFilters.push({ status: query.status });
    }
    if (query.gender) {
      andFilters.push({ gender: query.gender });
    }
    if (query.governorate) {
      andFilters.push({ governorate: query.governorate });
    }
    if (query.hasFamily === true) {
      andFilters.push({ memberships: { some: { isCurrent: true } } });
    } else if (query.hasFamily === false) {
      andFilters.push({ memberships: { none: { isCurrent: true } } });
    }
    if (query.search) {
      const normName = normalizeArabicName(query.search);
      const normId = normalizeIdentifier(query.search);
      const normPhone = normalizePhone(query.search);
      const orConditions: Prisma.BeneficiaryWhereInput[] = [
        { fileNumber: { startsWith: query.search.trim().toUpperCase() } },
      ];
      if (normName.length > 0) {
        orConditions.push({ fullNameNormalized: { contains: normName } });
      }
      if (normId && normId.length >= 3) {
        orConditions.push({ nationalIdNormalized: { startsWith: normId } });
      }
      if (normPhone) {
        orConditions.push({ phoneNormalized: { startsWith: normPhone } });
      }
      andFilters.push({ OR: orConditions });
    }
    if (query.cursor) {
      const decoded = decodeKeysetCursor(query.cursor);
      andFilters.push({
        OR: [
          { createdAt: { lt: decoded.createdAt } },
          { createdAt: decoded.createdAt, id: { lt: decoded.id } },
        ],
      });
    }

    const rows = await this.prisma.beneficiary.findMany({
      where: andFilters.length > 0 ? { AND: andFilters } : undefined,
      take: query.limit + 1,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: BENEFICIARY_SUMMARY_SELECT,
    });

    const hasMore = rows.length > query.limit;
    const pageRows = hasMore ? rows.slice(0, query.limit) : rows;
    const last = pageRows[pageRows.length - 1];

    return {
      data: pageRows.map(mapBeneficiarySummary),
      meta: {
        limit: query.limit,
        hasMore,
        nextCursor: hasMore && last ? encodeKeysetCursor(last.createdAt, last.id) : null,
      },
    };
  }

  async findById(id: string): Promise<BeneficiaryDetailDto> {
    const row = await this.prisma.beneficiary.findUnique({
      where: { id },
      select: BENEFICIARY_DETAIL_SELECT,
    });
    if (!row) {
      throw new NotFoundException('سجل المستفيد غير موجود.');
    }
    const duplicateCandidates = await this.duplicateReview.findForBeneficiary(id);
    return mapBeneficiaryDetail(row, duplicateCandidates);
  }

  async create(
    input: CreateBeneficiaryInput,
    actor: AuthenticatedUser,
    ctx: RequestContext,
  ): Promise<CreateBeneficiaryResponseDto> {
    const fullNameRaw = buildFullNameRaw(input);
    const fullNameNormalized = normalizeArabicName(fullNameRaw);
    const fullNameFuzzyKey = normalizeArabicFuzzyKey(fullNameRaw);
    const nationalIdRaw = emptyToNull(input.nationalIdRaw);
    const nationalIdType = nationalIdRaw ? (input.nationalIdType ?? null) : null;
    const nationalIdNormalized = normalizeIdentifier(nationalIdRaw);
    const phoneRaw = emptyToNull(input.phoneRaw);
    const phoneNormalized = normalizePhone(phoneRaw);
    const alternatePhoneRaw = emptyToNull(input.alternatePhoneRaw);
    const alternatePhoneNormalized = normalizePhone(alternatePhoneRaw);
    const dateOfBirth = input.dateOfBirth ? new Date(`${input.dateOfBirth}T00:00:00.000Z`) : null;

    let createdId: string;
    try {
      createdId = await this.prisma.$transaction(async (tx) => {
        const seqRows = await tx.$queryRaw<{ val: string }[]>`
          SELECT nextval('beneficiary_file_number_seq')::text AS val
        `;
        const year = new Date().getUTCFullYear();
        const fileNumber = `BEN-${year}-${seqRows[0]?.val ?? '100001'}`;

        const created = await tx.beneficiary.create({
          data: {
            fileNumber,
            firstName: input.firstName.trim(),
            fatherName: input.fatherName.trim(),
            grandfatherName: emptyToNull(input.grandfatherName),
            familyName: input.familyName.trim(),
            fullNameRaw,
            fullNameNormalized,
            fullNameFuzzyKey,
            gender: input.gender,
            dateOfBirth,
            nationalIdType,
            nationalIdRaw,
            nationalIdNormalized,
            phoneRaw,
            phoneNormalized,
            alternatePhoneRaw,
            alternatePhoneNormalized,
            governorate: emptyToNull(input.governorate),
            district: emptyToNull(input.district),
            addressLine: emptyToNull(input.addressLine),
            notes: emptyToNull(input.notes),
            status: 'ACTIVE',
            version: 1,
            createdById: actor.id,
            updatedById: actor.id,
          },
          select: { id: true, fileNumber: true },
        });

        await this.auditService.log(
          {
            actorUserId: actor.id,
            action: 'beneficiary.created',
            entityType: 'beneficiary',
            entityId: created.id,
            requestId: ctx.requestId,
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
            metadata: {
              fileNumber: created.fileNumber,
              hasNationalId: Boolean(nationalIdNormalized),
              nationalIdType,
              governorate: emptyToNull(input.governorate),
            },
          },
          tx,
        );

        return created.id;
      });
    } catch (err) {
      if (isUniqueConflict(err)) {
        throw new ConflictException(
          'يوجد مستفيد نشط مسجّل مسبقًا بنفس نوع ورقم الوثيقة. يُرجى مراجعة السجل القائم قبل إنشاء سجل جديد.',
        );
      }
      throw err;
    }

    // Advisory non-blocking duplicate candidate detection after commit (never auto-merges or rejects).
    const potentialDuplicatesCount = await this.duplicateReview.scanForBeneficiary(
      createdId,
      null,
      ctx,
    );
    const beneficiary = await this.findById(createdId);
    return { beneficiary, potentialDuplicatesCount };
  }

  async update(
    id: string,
    input: UpdateBeneficiaryInput,
    actor: AuthenticatedUser,
    ctx: RequestContext,
  ): Promise<BeneficiaryDetailDto> {
    const existing = await this.prisma.beneficiary.findUnique({
      where: { id },
      select: {
        id: true,
        firstName: true,
        fatherName: true,
        grandfatherName: true,
        familyName: true,
        nationalIdType: true,
        nationalIdRaw: true,
        status: true,
        version: true,
      },
    });
    if (!existing) {
      throw new NotFoundException('سجل المستفيد غير موجود.');
    }
    if (existing.status === 'ARCHIVED') {
      throw new BadRequestException('لا يمكن تعديل سجل مستفيد مؤرشف.');
    }

    const nextFirst = input.firstName ?? existing.firstName;
    const nextFather = input.fatherName ?? existing.fatherName;
    const nextGrandfather =
      input.grandfatherName !== undefined
        ? emptyToNull(input.grandfatherName)
        : existing.grandfatherName;
    const nextFamily = input.familyName ?? existing.familyName;
    const fullNameRaw = buildFullNameRaw({
      firstName: nextFirst,
      fatherName: nextFather,
      grandfatherName: nextGrandfather,
      familyName: nextFamily,
    });

    const nextNationalIdRaw =
      input.nationalIdRaw !== undefined ? emptyToNull(input.nationalIdRaw) : existing.nationalIdRaw;
    const nextNationalIdType =
      input.nationalIdType !== undefined ? input.nationalIdType : existing.nationalIdType;

    if (Boolean(nextNationalIdRaw) !== Boolean(nextNationalIdType)) {
      throw new BadRequestException('يجب إدخال نوع الوثيقة ورقمها معًا أو تركهما فارغَين.');
    }

    const data: Prisma.BeneficiaryUncheckedUpdateManyInput = {
      firstName: nextFirst,
      fatherName: nextFather,
      grandfatherName: nextGrandfather,
      familyName: nextFamily,
      fullNameRaw,
      fullNameNormalized: normalizeArabicName(fullNameRaw),
      fullNameFuzzyKey: normalizeArabicFuzzyKey(fullNameRaw),
      updatedById: actor.id,
      version: { increment: 1 },
    };

    if (input.gender !== undefined) data.gender = input.gender;
    if (input.dateOfBirth !== undefined) {
      data.dateOfBirth = input.dateOfBirth ? new Date(`${input.dateOfBirth}T00:00:00.000Z`) : null;
    }
    if (input.nationalIdType !== undefined || input.nationalIdRaw !== undefined) {
      data.nationalIdType = nextNationalIdType;
      data.nationalIdRaw = nextNationalIdRaw;
      data.nationalIdNormalized = normalizeIdentifier(nextNationalIdRaw);
    }
    if (input.phoneRaw !== undefined) {
      const phone = emptyToNull(input.phoneRaw);
      data.phoneRaw = phone;
      data.phoneNormalized = normalizePhone(phone);
    }
    if (input.alternatePhoneRaw !== undefined) {
      const altPhone = emptyToNull(input.alternatePhoneRaw);
      data.alternatePhoneRaw = altPhone;
      data.alternatePhoneNormalized = normalizePhone(altPhone);
    }
    if (input.governorate !== undefined) data.governorate = emptyToNull(input.governorate);
    if (input.district !== undefined) data.district = emptyToNull(input.district);
    if (input.addressLine !== undefined) data.addressLine = emptyToNull(input.addressLine);
    if (input.notes !== undefined) data.notes = emptyToNull(input.notes);

    const changedFields = Object.keys(input).filter((k) => k !== 'version');

    try {
      await this.prisma.$transaction(async (tx) => {
        const res = await tx.beneficiary.updateMany({
          where: { id, version: input.version, status: 'ACTIVE' },
          data,
        });
        if (res.count === 0) {
          throw new ConflictException(
            'تم تعديل سجل المستفيد من قِبَل مستخدم آخر؛ يُرجى تحديث الصفحة وإعادة المحاولة.',
          );
        }

        await this.auditService.log(
          {
            actorUserId: actor.id,
            action: 'beneficiary.updated',
            entityType: 'beneficiary',
            entityId: id,
            requestId: ctx.requestId,
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
            metadata: { changedFields, expectedVersion: input.version },
          },
          tx,
        );
      });
    } catch (err) {
      if (isUniqueConflict(err)) {
        throw new ConflictException('يوجد مستفيد نشط آخر مسجّل بنفس نوع ورقم الوثيقة.');
      }
      throw err;
    }

    const identityTouched = changedFields.some((f) =>
      [
        'firstName',
        'fatherName',
        'grandfatherName',
        'familyName',
        'dateOfBirth',
        'nationalIdType',
        'nationalIdRaw',
        'phoneRaw',
        'alternatePhoneRaw',
        'governorate',
      ].includes(f),
    );
    if (identityTouched) {
      await this.duplicateReview.scanForBeneficiary(id, null, ctx);
    }

    return this.findById(id);
  }

  async archive(
    id: string,
    input: ArchiveRecordInput,
    actor: AuthenticatedUser,
    ctx: RequestContext,
  ): Promise<BeneficiaryDetailDto> {
    const existing = await this.prisma.beneficiary.findUnique({
      where: { id },
      select: {
        id: true,
        status: true,
        version: true,
        memberships: {
          where: { isCurrent: true },
          select: {
            id: true,
            familyId: true,
            relationshipType: true,
            family: {
              select: {
                _count: { select: { memberships: { where: { isCurrent: true } } } },
              },
            },
          },
        },
      },
    });
    if (!existing) {
      throw new NotFoundException('سجل المستفيد غير موجود.');
    }
    if (existing.status === 'ARCHIVED') {
      throw new BadRequestException('السجل مؤرشف مسبقًا.');
    }

    const currentMembership = existing.memberships[0];
    if (
      currentMembership &&
      currentMembership.relationshipType === 'HEAD' &&
      currentMembership.family._count.memberships > 1 &&
      !input.allowHeadlessFamily
    ) {
      throw new BadRequestException(
        'هذا المستفيد هو رب الأسرة الحالية ويوجد أفراد نشطون آخرون؛ يُرجى تعيين ممثل بديل أولًا أو تأكيد ترك الأسرة مؤقتًا بدون ممثل.',
      );
    }

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.beneficiary.updateMany({
        where: { id, version: input.version, status: 'ACTIVE' },
        data: {
          status: 'ARCHIVED',
          archivedAt: now,
          archivedById: actor.id,
          archiveReason: input.reason,
          updatedById: actor.id,
          version: { increment: 1 },
        },
      });
      if (updated.count === 0) {
        throw new ConflictException(
          'تم تعديل سجل المستفيد من قِبَل مستخدم آخر؛ يُرجى تحديث الصفحة وإعادة المحاولة.',
        );
      }

      if (currentMembership) {
        await tx.familyMembership.update({
          where: { id: currentMembership.id },
          data: {
            isCurrent: false,
            leftAt: now,
            leaveReason: `أرشفة المستفيد: ${input.reason}`,
            endedById: actor.id,
          },
        });
        if (currentMembership.relationshipType === 'HEAD') {
          await tx.family.update({
            where: { id: currentMembership.familyId },
            data: { headBeneficiaryId: null, updatedById: actor.id, version: { increment: 1 } },
          });
        }
      }

      await this.auditService.log(
        {
          actorUserId: actor.id,
          action: 'beneficiary.archived',
          entityType: 'beneficiary',
          entityId: id,
          requestId: ctx.requestId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: {
            reason: input.reason,
            endedMembership: Boolean(currentMembership),
          },
        },
        tx,
      );
    });

    return this.findById(id);
  }
}

function isUniqueConflict(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code: unknown }).code === 'P2002'
  );
}

function mapBeneficiarySummary(row: {
  id: string;
  fileNumber: string;
  fullNameRaw: string;
  gender: 'MALE' | 'FEMALE' | 'UNKNOWN';
  dateOfBirth: Date | null;
  nationalIdType: 'NATIONAL_ID' | 'PASSPORT' | 'REFUGEE_CARD' | 'CIVIL_REGISTRY' | 'OTHER' | null;
  nationalIdRaw: string | null;
  phoneRaw: string | null;
  governorate: string | null;
  district: string | null;
  status: 'ACTIVE' | 'ARCHIVED';
  version: number;
  createdAt: Date;
  updatedAt: Date;
  memberships: {
    relationshipType:
      | 'HEAD'
      | 'SPOUSE'
      | 'SON'
      | 'DAUGHTER'
      | 'FATHER'
      | 'MOTHER'
      | 'BROTHER'
      | 'SISTER'
      | 'GRANDPARENT'
      | 'GRANDCHILD'
      | 'DEPENDENT'
      | 'OTHER';
    family: { id: string; familyCode: string; familyName: string };
  }[];
}): BeneficiarySummaryDto {
  const activeMembership = row.memberships[0];
  return {
    id: row.id,
    fileNumber: row.fileNumber,
    fullNameRaw: row.fullNameRaw,
    gender: row.gender,
    dateOfBirth: row.dateOfBirth ? row.dateOfBirth.toISOString().slice(0, 10) : null,
    nationalIdType: row.nationalIdType,
    nationalIdRaw: row.nationalIdRaw,
    phoneRaw: row.phoneRaw,
    governorate: row.governorate,
    district: row.district,
    status: row.status,
    version: row.version,
    currentFamily: activeMembership
      ? {
          id: activeMembership.family.id,
          familyCode: activeMembership.family.familyCode,
          familyName: activeMembership.family.familyName,
          relationshipType: activeMembership.relationshipType,
        }
      : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapBeneficiaryDetail(
  row: {
    id: string;
    fileNumber: string;
    firstName: string;
    fatherName: string;
    grandfatherName: string | null;
    familyName: string;
    fullNameRaw: string;
    fullNameNormalized: string;
    fullNameFuzzyKey: string;
    gender: 'MALE' | 'FEMALE' | 'UNKNOWN';
    dateOfBirth: Date | null;
    nationalIdType: 'NATIONAL_ID' | 'PASSPORT' | 'REFUGEE_CARD' | 'CIVIL_REGISTRY' | 'OTHER' | null;
    nationalIdRaw: string | null;
    phoneRaw: string | null;
    alternatePhoneRaw: string | null;
    governorate: string | null;
    district: string | null;
    addressLine: string | null;
    notes: string | null;
    status: 'ACTIVE' | 'ARCHIVED';
    version: number;
    archivedAt: Date | null;
    archiveReason: string | null;
    createdAt: Date;
    updatedAt: Date;
    memberships: {
      id: string;
      familyId: string;
      beneficiaryId: string;
      relationshipType:
        | 'HEAD'
        | 'SPOUSE'
        | 'SON'
        | 'DAUGHTER'
        | 'FATHER'
        | 'MOTHER'
        | 'BROTHER'
        | 'SISTER'
        | 'GRANDPARENT'
        | 'GRANDCHILD'
        | 'DEPENDENT'
        | 'OTHER';
      isCurrent: boolean;
      joinedAt: Date;
      leftAt: Date | null;
      leaveReason: string | null;
      family: { familyCode: string; familyName: string };
    }[];
  },
  duplicateCandidates: BeneficiaryDetailDto['duplicateCandidates'],
): BeneficiaryDetailDto {
  const current = row.memberships.find((m) => m.isCurrent);
  return {
    id: row.id,
    fileNumber: row.fileNumber,
    firstName: row.firstName,
    fatherName: row.fatherName,
    grandfatherName: row.grandfatherName,
    familyName: row.familyName,
    fullNameRaw: row.fullNameRaw,
    fullNameNormalized: row.fullNameNormalized,
    fullNameFuzzyKey: row.fullNameFuzzyKey,
    gender: row.gender,
    dateOfBirth: row.dateOfBirth ? row.dateOfBirth.toISOString().slice(0, 10) : null,
    nationalIdType: row.nationalIdType,
    nationalIdRaw: row.nationalIdRaw,
    phoneRaw: row.phoneRaw,
    alternatePhoneRaw: row.alternatePhoneRaw,
    governorate: row.governorate,
    district: row.district,
    addressLine: row.addressLine,
    notes: row.notes,
    status: row.status,
    version: row.version,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    archiveReason: row.archiveReason,
    currentFamily: current
      ? {
          id: current.familyId,
          familyCode: current.family.familyCode,
          familyName: current.family.familyName,
          relationshipType: current.relationshipType,
        }
      : null,
    membershipHistory: row.memberships.map((m) => ({
      id: m.id,
      familyId: m.familyId,
      familyCode: m.family.familyCode,
      familyName: m.family.familyName,
      beneficiaryId: m.beneficiaryId,
      beneficiaryFileNumber: row.fileNumber,
      beneficiaryFullNameRaw: row.fullNameRaw,
      relationshipType: m.relationshipType,
      isCurrent: m.isCurrent,
      joinedAt: m.joinedAt.toISOString(),
      leftAt: m.leftAt ? m.leftAt.toISOString() : null,
      leaveReason: m.leaveReason,
    })),
    duplicateCandidates,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
