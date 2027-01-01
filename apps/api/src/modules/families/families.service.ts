import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  normalizeArabicName,
  normalizePhone,
  type AddFamilyMemberInput,
  type CreateFamilyInput,
  type CursorPaginatedResponse,
  type EndFamilyMembershipInput,
  type FamilyDetailDto,
  type FamilyMembershipHistoryItemDto,
  type FamilySummaryDto,
  type ListFamiliesQuery,
  type UpdateFamilyInput,
  type UpdateFamilyMembershipInput,
} from '@sanad/shared';
import type { Prisma } from '../../generated/prisma/client.js';
import type { AuthenticatedUser, RequestContext } from '../../common/types/auth.types.js';
import { decodeKeysetCursor, encodeKeysetCursor } from '../../common/utils/pagination.util.js';
import { AuditService } from '../audit/audit.service.js';
import { PrismaService } from '../database/prisma.service.js';

const FAMILY_SUMMARY_SELECT = {
  id: true,
  familyCode: true,
  familyName: true,
  governorate: true,
  district: true,
  primaryPhoneRaw: true,
  status: true,
  version: true,
  createdAt: true,
  updatedAt: true,
  headBeneficiary: {
    select: { id: true, fileNumber: true, fullNameRaw: true },
  },
  _count: {
    select: { memberships: { where: { isCurrent: true } } },
  },
} satisfies Prisma.FamilySelect;

const FAMILY_DETAIL_SELECT = {
  ...FAMILY_SUMMARY_SELECT,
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
      beneficiary: { select: { fileNumber: true, fullNameRaw: true } },
    },
  },
} satisfies Prisma.FamilySelect;

function emptyToNull(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

@Injectable()
export class FamiliesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async list(query: ListFamiliesQuery): Promise<CursorPaginatedResponse<FamilySummaryDto>> {
    const andFilters: Prisma.FamilyWhereInput[] = [];
    if (query.status) {
      andFilters.push({ status: query.status });
    }
    if (query.governorate) {
      andFilters.push({ governorate: query.governorate });
    }
    if (query.search) {
      const normName = normalizeArabicName(query.search);
      const orConds: Prisma.FamilyWhereInput[] = [
        { familyCode: { startsWith: query.search.trim().toUpperCase() } },
      ];
      if (normName.length > 0) {
        orConds.push({ familyNameNormalized: { contains: normName } });
      }
      andFilters.push({ OR: orConds });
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

    const rows = await this.prisma.family.findMany({
      where: andFilters.length > 0 ? { AND: andFilters } : undefined,
      take: query.limit + 1,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: FAMILY_SUMMARY_SELECT,
    });

    const hasMore = rows.length > query.limit;
    const pageRows = hasMore ? rows.slice(0, query.limit) : rows;
    const last = pageRows[pageRows.length - 1];

    return {
      data: pageRows.map(mapFamilySummary),
      meta: {
        limit: query.limit,
        hasMore,
        nextCursor: hasMore && last ? encodeKeysetCursor(last.createdAt, last.id) : null,
      },
    };
  }

  async findById(id: string): Promise<FamilyDetailDto> {
    const row = await this.prisma.family.findUnique({
      where: { id },
      select: FAMILY_DETAIL_SELECT,
    });
    if (!row) {
      throw new NotFoundException('سجل الأسرة غير موجود.');
    }
    return mapFamilyDetail(row);
  }

  async create(
    input: CreateFamilyInput,
    actor: AuthenticatedUser,
    ctx: RequestContext,
  ): Promise<FamilyDetailDto> {
    const phoneRaw = emptyToNull(input.primaryPhoneRaw);
    const createdId = await this.prisma.$transaction(async (tx) => {
      if (input.headBeneficiaryId) {
        await this.ensureActiveBeneficiary(tx, input.headBeneficiaryId);
        await this.handleExistingMembershipForTransfer(
          tx,
          input.headBeneficiaryId,
          null,
          input.transferIfAlreadyMember,
          'نقل لتأسيس أسرة جديدة',
          actor.id,
        );
      }

      const seqRows = await tx.$queryRaw<{ val: string }[]>`
        SELECT nextval('family_code_seq')::text AS val
      `;
      const year = new Date().getUTCFullYear();
      const familyCode = `FAM-${year}-${seqRows[0]?.val ?? '100001'}`;

      const family = await tx.family.create({
        data: {
          familyCode,
          familyName: input.familyName.trim(),
          familyNameNormalized: normalizeArabicName(input.familyName),
          headBeneficiaryId: input.headBeneficiaryId ?? null,
          governorate: emptyToNull(input.governorate),
          district: emptyToNull(input.district),
          addressLine: emptyToNull(input.addressLine),
          primaryPhoneRaw: phoneRaw,
          primaryPhoneNormalized: normalizePhone(phoneRaw),
          notes: emptyToNull(input.notes),
          status: 'ACTIVE',
          version: 1,
          createdById: actor.id,
          updatedById: actor.id,
        },
        select: { id: true, familyCode: true },
      });

      if (input.headBeneficiaryId) {
        await tx.familyMembership.create({
          data: {
            familyId: family.id,
            beneficiaryId: input.headBeneficiaryId,
            relationshipType: 'HEAD',
            isCurrent: true,
            addedById: actor.id,
          },
        });
      }

      await this.auditService.log(
        {
          actorUserId: actor.id,
          action: 'family.created',
          entityType: 'family',
          entityId: family.id,
          requestId: ctx.requestId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: {
            familyCode: family.familyCode,
            headBeneficiaryId: input.headBeneficiaryId ?? null,
          },
        },
        tx,
      );

      return family.id;
    });

    return this.findById(createdId);
  }

  async update(
    id: string,
    input: UpdateFamilyInput,
    actor: AuthenticatedUser,
    ctx: RequestContext,
  ): Promise<FamilyDetailDto> {
    const existing = await this.prisma.family.findUnique({
      where: { id },
      select: { id: true, status: true },
    });
    if (!existing) {
      throw new NotFoundException('سجل الأسرة غير موجود.');
    }
    if (existing.status === 'ARCHIVED') {
      throw new BadRequestException('لا يمكن تعديل سجل أسرة مؤرشف.');
    }

    const data: Prisma.FamilyUncheckedUpdateManyInput = {
      updatedById: actor.id,
      version: { increment: 1 },
    };
    if (input.familyName !== undefined) {
      data.familyName = input.familyName.trim();
      data.familyNameNormalized = normalizeArabicName(input.familyName);
    }
    if (input.governorate !== undefined) data.governorate = emptyToNull(input.governorate);
    if (input.district !== undefined) data.district = emptyToNull(input.district);
    if (input.addressLine !== undefined) data.addressLine = emptyToNull(input.addressLine);
    if (input.primaryPhoneRaw !== undefined) {
      const phone = emptyToNull(input.primaryPhoneRaw);
      data.primaryPhoneRaw = phone;
      data.primaryPhoneNormalized = normalizePhone(phone);
    }
    if (input.notes !== undefined) data.notes = emptyToNull(input.notes);

    await this.prisma.$transaction(async (tx) => {
      const res = await tx.family.updateMany({
        where: { id, version: input.version, status: 'ACTIVE' },
        data,
      });
      if (res.count === 0) {
        throw new ConflictException(
          'تم تعديل سجل الأسرة من قِبَل مستخدم آخر؛ يُرجى تحديث الصفحة وإعادة المحاولة.',
        );
      }

      await this.auditService.log(
        {
          actorUserId: actor.id,
          action: 'family.updated',
          entityType: 'family',
          entityId: id,
          requestId: ctx.requestId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { changedFields: Object.keys(input).filter((k) => k !== 'version') },
        },
        tx,
      );
    });

    return this.findById(id);
  }

  async addMember(
    familyId: string,
    input: AddFamilyMemberInput,
    actor: AuthenticatedUser,
    ctx: RequestContext,
  ): Promise<FamilyDetailDto> {
    await this.prisma.$transaction(async (tx) => {
      const family = await tx.family.findUnique({
        where: { id: familyId },
        select: { id: true, status: true, headBeneficiaryId: true },
      });
      if (!family) {
        throw new NotFoundException('سجل الأسرة غير موجود.');
      }
      if (family.status !== 'ACTIVE') {
        throw new BadRequestException('لا يمكن إضافة أفراد إلى أسرة مؤرشفة.');
      }

      await this.ensureActiveBeneficiary(tx, input.beneficiaryId);

      const previousFamilyId = await this.handleExistingMembershipForTransfer(
        tx,
        input.beneficiaryId,
        familyId,
        input.transferIfAlreadyMember,
        input.transferReason ?? 'نقل إلى أسرة أخرى',
        actor.id,
      );

      if (input.relationshipType === 'HEAD') {
        await this.ensureSingleHead(tx, familyId, input.replaceExistingHead, null, actor.id);
      }

      await tx.familyMembership.create({
        data: {
          familyId,
          beneficiaryId: input.beneficiaryId,
          relationshipType: input.relationshipType,
          isCurrent: true,
          addedById: actor.id,
        },
      });

      if (input.relationshipType === 'HEAD') {
        await tx.family.update({
          where: { id: familyId },
          data: {
            headBeneficiaryId: input.beneficiaryId,
            updatedById: actor.id,
            version: { increment: 1 },
          },
        });
      }

      await this.auditService.log(
        {
          actorUserId: actor.id,
          action: previousFamilyId ? 'family.member_transferred' : 'family.member_added',
          entityType: 'family',
          entityId: familyId,
          requestId: ctx.requestId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: {
            beneficiaryId: input.beneficiaryId,
            relationshipType: input.relationshipType,
            previousFamilyId,
          },
        },
        tx,
      );
    });

    return this.findById(familyId);
  }

  async updateMembership(
    familyId: string,
    membershipId: string,
    input: UpdateFamilyMembershipInput,
    actor: AuthenticatedUser,
    ctx: RequestContext,
  ): Promise<FamilyDetailDto> {
    await this.prisma.$transaction(async (tx) => {
      const membership = await tx.familyMembership.findFirst({
        where: { id: membershipId, familyId, isCurrent: true },
        select: { id: true, beneficiaryId: true, relationshipType: true },
      });
      if (!membership) {
        throw new NotFoundException('العضوية النشطة غير موجودة.');
      }

      if (membership.relationshipType === input.relationshipType) {
        return;
      }

      if (input.relationshipType === 'HEAD') {
        await this.ensureSingleHead(
          tx,
          familyId,
          input.replaceExistingHead,
          membership.id,
          actor.id,
        );
      }

      await tx.familyMembership.update({
        where: { id: membershipId },
        data: { relationshipType: input.relationshipType },
      });

      if (input.relationshipType === 'HEAD') {
        await tx.family.update({
          where: { id: familyId },
          data: {
            headBeneficiaryId: membership.beneficiaryId,
            updatedById: actor.id,
            version: { increment: 1 },
          },
        });
      } else if (membership.relationshipType === 'HEAD') {
        await tx.family.update({
          where: { id: familyId },
          data: { headBeneficiaryId: null, updatedById: actor.id, version: { increment: 1 } },
        });
      }

      await this.auditService.log(
        {
          actorUserId: actor.id,
          action: 'family.membership_updated',
          entityType: 'family',
          entityId: familyId,
          requestId: ctx.requestId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: {
            membershipId,
            beneficiaryId: membership.beneficiaryId,
            previousRelationship: membership.relationshipType,
            nextRelationship: input.relationshipType,
          },
        },
        tx,
      );
    });

    return this.findById(familyId);
  }

  async endMembership(
    familyId: string,
    membershipId: string,
    input: EndFamilyMembershipInput,
    actor: AuthenticatedUser,
    ctx: RequestContext,
  ): Promise<FamilyDetailDto> {
    await this.prisma.$transaction(async (tx) => {
      const membership = await tx.familyMembership.findFirst({
        where: { id: membershipId, familyId, isCurrent: true },
        select: { id: true, beneficiaryId: true, relationshipType: true },
      });
      if (!membership) {
        throw new NotFoundException('العضوية النشطة غير موجودة.');
      }

      const activeCount = await tx.familyMembership.count({
        where: { familyId, isCurrent: true },
      });
      if (membership.relationshipType === 'HEAD' && activeCount > 1 && !input.allowHeadlessFamily) {
        throw new BadRequestException(
          'لا يمكن إنهاء عضوية رب الأسرة مع وجود أفراد نشطين آخرين دون تعيين ممثل بديل أولًا.',
        );
      }

      await tx.familyMembership.update({
        where: { id: membershipId },
        data: {
          isCurrent: false,
          leftAt: new Date(),
          leaveReason: input.reason,
          endedById: actor.id,
        },
      });

      if (membership.relationshipType === 'HEAD') {
        await tx.family.update({
          where: { id: familyId },
          data: { headBeneficiaryId: null, updatedById: actor.id, version: { increment: 1 } },
        });
      }

      await this.auditService.log(
        {
          actorUserId: actor.id,
          action: 'family.membership_ended',
          entityType: 'family',
          entityId: familyId,
          requestId: ctx.requestId,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: {
            membershipId,
            beneficiaryId: membership.beneficiaryId,
            reason: input.reason,
          },
        },
        tx,
      );
    });

    return this.findById(familyId);
  }

  private async ensureActiveBeneficiary(
    tx: Prisma.TransactionClient,
    beneficiaryId: string,
  ): Promise<void> {
    const ben = await tx.beneficiary.findUnique({
      where: { id: beneficiaryId },
      select: { id: true, status: true },
    });
    if (!ben) {
      throw new NotFoundException('المستفيد المحدد غير موجود.');
    }
    if (ben.status !== 'ACTIVE') {
      throw new BadRequestException('لا يمكن إلحاق مستفيد مؤرشف بأسرة نشطة.');
    }
  }

  private async handleExistingMembershipForTransfer(
    tx: Prisma.TransactionClient,
    beneficiaryId: string,
    targetFamilyId: string | null,
    transferAllowed: boolean,
    reason: string,
    actorId: string,
  ): Promise<string | null> {
    const current = await tx.familyMembership.findFirst({
      where: { beneficiaryId, isCurrent: true },
      select: { id: true, familyId: true, relationshipType: true },
    });
    if (!current) return null;

    if (targetFamilyId && current.familyId === targetFamilyId) {
      throw new ConflictException('هذا المستفيد عضو نشط بالفعل في هذه الأسرة.');
    }

    if (!transferAllowed) {
      throw new ConflictException(
        'المستفيد مرتبط حاليًا بأسرة أخرى؛ فعّل خيار النقل مع حفظ السجل التاريخي لإتمام العملية.',
      );
    }

    await tx.familyMembership.update({
      where: { id: current.id },
      data: {
        isCurrent: false,
        leftAt: new Date(),
        leaveReason: reason,
        endedById: actorId,
      },
    });

    if (current.relationshipType === 'HEAD') {
      await tx.family.update({
        where: { id: current.familyId },
        data: { headBeneficiaryId: null, updatedById: actorId, version: { increment: 1 } },
      });
    }

    return current.familyId;
  }

  private async ensureSingleHead(
    tx: Prisma.TransactionClient,
    familyId: string,
    replaceExistingHead: boolean,
    excludeMembershipId: string | null,
    actorId: string,
  ): Promise<void> {
    const currentHead = await tx.familyMembership.findFirst({
      where: {
        familyId,
        isCurrent: true,
        relationshipType: 'HEAD',
        ...(excludeMembershipId ? { id: { not: excludeMembershipId } } : {}),
      },
      select: { id: true },
    });
    if (!currentHead) return;

    if (!replaceExistingHead) {
      throw new ConflictException(
        'للأسرة ممثل (رب أسرة) حالي بالفعل؛ فعّل خيار استبدال رب الأسرة لتحديث التمثيل بأمان.',
      );
    }

    await tx.familyMembership.update({
      where: { id: currentHead.id },
      data: { relationshipType: 'OTHER' },
    });
    await tx.family.update({
      where: { id: familyId },
      data: { updatedById: actorId },
    });
  }
}

function mapFamilySummary(row: {
  id: string;
  familyCode: string;
  familyName: string;
  governorate: string | null;
  district: string | null;
  primaryPhoneRaw: string | null;
  status: 'ACTIVE' | 'ARCHIVED';
  version: number;
  createdAt: Date;
  updatedAt: Date;
  headBeneficiary: { id: string; fileNumber: string; fullNameRaw: string } | null;
  _count: { memberships: number };
}): FamilySummaryDto {
  return {
    id: row.id,
    familyCode: row.familyCode,
    familyName: row.familyName,
    governorate: row.governorate,
    district: row.district,
    primaryPhoneRaw: row.primaryPhoneRaw,
    status: row.status,
    version: row.version,
    headBeneficiary: row.headBeneficiary,
    activeMemberCount: row._count.memberships,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapFamilyDetail(row: {
  id: string;
  familyCode: string;
  familyName: string;
  governorate: string | null;
  district: string | null;
  primaryPhoneRaw: string | null;
  addressLine: string | null;
  notes: string | null;
  status: 'ACTIVE' | 'ARCHIVED';
  version: number;
  archivedAt: Date | null;
  archiveReason: string | null;
  createdAt: Date;
  updatedAt: Date;
  headBeneficiary: { id: string; fileNumber: string; fullNameRaw: string } | null;
  _count: { memberships: number };
  memberships: {
    id: string;
    familyId: string;
    beneficiaryId: string;
    relationshipType: FamilyMembershipHistoryItemDto['relationshipType'];
    isCurrent: boolean;
    joinedAt: Date;
    leftAt: Date | null;
    leaveReason: string | null;
    beneficiary: { fileNumber: string; fullNameRaw: string };
  }[];
}): FamilyDetailDto {
  const mapped: FamilyMembershipHistoryItemDto[] = row.memberships.map((m) => ({
    id: m.id,
    familyId: m.familyId,
    familyCode: row.familyCode,
    familyName: row.familyName,
    beneficiaryId: m.beneficiaryId,
    beneficiaryFileNumber: m.beneficiary.fileNumber,
    beneficiaryFullNameRaw: m.beneficiary.fullNameRaw,
    relationshipType: m.relationshipType,
    isCurrent: m.isCurrent,
    joinedAt: m.joinedAt.toISOString(),
    leftAt: m.leftAt ? m.leftAt.toISOString() : null,
    leaveReason: m.leaveReason,
  }));

  return {
    ...mapFamilySummary(row),
    addressLine: row.addressLine,
    notes: row.notes,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    archiveReason: row.archiveReason,
    activeMembers: mapped.filter((m) => m.isCurrent),
    pastMembers: mapped.filter((m) => !m.isCurrent),
  };
}
