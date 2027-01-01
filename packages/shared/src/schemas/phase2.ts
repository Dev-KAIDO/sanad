import { z } from 'zod';
import { CursorPaginationQuerySchema, UuidSchema } from './common.js';

export const RECORD_STATUSES = ['ACTIVE', 'ARCHIVED'] as const;
export type RecordStatus = (typeof RECORD_STATUSES)[number];

export const RECORD_STATUS_LABELS_AR: Record<RecordStatus, string> = {
  ACTIVE: 'نشط',
  ARCHIVED: 'مؤرشف',
};

export const GENDERS = ['MALE', 'FEMALE', 'UNKNOWN'] as const;
export type Gender = (typeof GENDERS)[number];

export const GENDER_LABELS_AR: Record<Gender, string> = {
  MALE: 'ذكر',
  FEMALE: 'أنثى',
  UNKNOWN: 'غير محدد',
};

export const NATIONAL_ID_TYPES = [
  'NATIONAL_ID',
  'PASSPORT',
  'REFUGEE_CARD',
  'CIVIL_REGISTRY',
  'OTHER',
] as const;
export type NationalIdType = (typeof NATIONAL_ID_TYPES)[number];

export const NATIONAL_ID_TYPE_LABELS_AR: Record<NationalIdType, string> = {
  NATIONAL_ID: 'بطاقة هوية وطنية',
  PASSPORT: 'جواز سفر',
  REFUGEE_CARD: 'بطاقة لجوء',
  CIVIL_REGISTRY: 'سجل مدني',
  OTHER: 'وثيقة أخرى',
};

export const RELATIONSHIP_TYPES = [
  'HEAD',
  'SPOUSE',
  'SON',
  'DAUGHTER',
  'FATHER',
  'MOTHER',
  'BROTHER',
  'SISTER',
  'GRANDPARENT',
  'GRANDCHILD',
  'DEPENDENT',
  'OTHER',
] as const;
export type RelationshipType = (typeof RELATIONSHIP_TYPES)[number];

export const RELATIONSHIP_TYPE_LABELS_AR: Record<RelationshipType, string> = {
  HEAD: 'رب الأسرة / الممثل',
  SPOUSE: 'زوج / زوجة',
  SON: 'ابن',
  DAUGHTER: 'ابنة',
  FATHER: 'أب',
  MOTHER: 'أم',
  BROTHER: 'أخ',
  SISTER: 'أخت',
  GRANDPARENT: 'جد / جدة',
  GRANDCHILD: 'حفيد / حفيدة',
  DEPENDENT: 'مُعال',
  OTHER: 'أخرى',
};

export const DUPLICATE_CONFIDENCE_LEVELS = ['LOW', 'MEDIUM', 'HIGH'] as const;
export type DuplicateConfidenceLevel = (typeof DUPLICATE_CONFIDENCE_LEVELS)[number];

export const DUPLICATE_CONFIDENCE_LABELS_AR: Record<DuplicateConfidenceLevel, string> = {
  LOW: 'منخفضة',
  MEDIUM: 'متوسطة',
  HIGH: 'مرتفعة',
};

export const DUPLICATE_REVIEW_STATUSES = [
  'PENDING',
  'CONFIRMED_DUPLICATE',
  'DISMISSED',
  'DEFERRED',
] as const;
export type DuplicateReviewStatus = (typeof DUPLICATE_REVIEW_STATUSES)[number];

export const DUPLICATE_REVIEW_STATUS_LABELS_AR: Record<DuplicateReviewStatus, string> = {
  PENDING: 'بانتظار المراجعة',
  CONFIRMED_DUPLICATE: 'مؤكد كتكرار',
  DISMISSED: 'تم رفض التطابق',
  DEFERRED: 'مؤجّل للمراجعة',
};

const OptionalIsoDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'صيغة التاريخ يجب أن تكون YYYY-MM-DD')
  .refine((val) => {
    const parsed = new Date(`${val}T00:00:00.000Z`);
    if (Number.isNaN(parsed.getTime())) return false;
    return parsed.toISOString().slice(0, 10) === val && parsed <= new Date();
  }, 'تاريخ الميلاد غير صالح أو في المستقبل')
  .nullable()
  .optional();

const OptionalText = (max: number) => z.string().trim().max(max).nullable().optional();

const NamePartSchema = (label: string) =>
  z.string().trim().min(2, `${label} يجب أن يتكون من حرفين على الأقل`).max(80, `${label} طويل جدًا`);

export const CreateBeneficiarySchema = z
  .strictObject({
    firstName: NamePartSchema('الاسم الأول'),
    fatherName: NamePartSchema('اسم الأب'),
    grandfatherName: z.string().trim().min(2).max(80).nullable().optional(),
    familyName: NamePartSchema('اسم العائلة'),
    gender: z.enum(GENDERS).default('UNKNOWN'),
    dateOfBirth: OptionalIsoDateSchema,
    nationalIdType: z.enum(NATIONAL_ID_TYPES).nullable().optional(),
    nationalIdRaw: OptionalText(64),
    phoneRaw: OptionalText(40),
    alternatePhoneRaw: OptionalText(40),
    governorate: OptionalText(100),
    district: OptionalText(100),
    addressLine: OptionalText(300),
    notes: OptionalText(1000),
  })
  .superRefine((val, ctx) => {
    const hasType = Boolean(val.nationalIdType);
    const hasId = Boolean(val.nationalIdRaw && val.nationalIdRaw.trim().length > 0);
    if (hasType !== hasId) {
      ctx.addIssue({
        code: 'custom',
        path: [hasId ? 'nationalIdType' : 'nationalIdRaw'],
        message: 'يجب إدخال نوع الوثيقة ورقمها معًا أو تركهما فارغَين',
      });
    }
  });
export type CreateBeneficiaryInput = z.infer<typeof CreateBeneficiarySchema>;

export const UpdateBeneficiarySchema = z
  .strictObject({
    version: z.number().int().min(1),
    firstName: NamePartSchema('الاسم الأول').optional(),
    fatherName: NamePartSchema('اسم الأب').optional(),
    grandfatherName: z.string().trim().min(2).max(80).nullable().optional(),
    familyName: NamePartSchema('اسم العائلة').optional(),
    gender: z.enum(GENDERS).optional(),
    dateOfBirth: OptionalIsoDateSchema,
    nationalIdType: z.enum(NATIONAL_ID_TYPES).nullable().optional(),
    nationalIdRaw: OptionalText(64),
    phoneRaw: OptionalText(40),
    alternatePhoneRaw: OptionalText(40),
    governorate: OptionalText(100),
    district: OptionalText(100),
    addressLine: OptionalText(300),
    notes: OptionalText(1000),
  })
  .refine((val) => Object.keys(val).some((k) => k !== 'version'), {
    message: 'يجب إرسال حقل واحد على الأقل للتحديث',
  });
export type UpdateBeneficiaryInput = z.infer<typeof UpdateBeneficiarySchema>;

export const ArchiveRecordSchema = z.strictObject({
  version: z.number().int().min(1),
  reason: z.string().trim().min(3, 'يُرجى توضيح سبب الأرشفة (3 أحرف على الأقل)').max(300),
  allowHeadlessFamily: z.boolean().optional(),
});
export type ArchiveRecordInput = z.infer<typeof ArchiveRecordSchema>;

export const ListBeneficiariesQuerySchema = CursorPaginationQuerySchema.extend({
  search: z.string().trim().max(120).optional(),
  status: z.enum(RECORD_STATUSES).optional(),
  gender: z.enum(GENDERS).optional(),
  governorate: z.string().trim().max(100).optional(),
  hasFamily: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});
export type ListBeneficiariesQuery = z.infer<typeof ListBeneficiariesQuerySchema>;

export const CreateFamilySchema = z.strictObject({
  familyName: z.string().trim().min(2, 'اسم الأسرة مطلوب').max(160),
  headBeneficiaryId: UuidSchema.nullable().optional(),
  governorate: OptionalText(100),
  district: OptionalText(100),
  addressLine: OptionalText(300),
  primaryPhoneRaw: OptionalText(40),
  notes: OptionalText(1000),
  transferIfAlreadyMember: z.boolean().default(false),
});
export type CreateFamilyInput = z.infer<typeof CreateFamilySchema>;

export const UpdateFamilySchema = z
  .strictObject({
    version: z.number().int().min(1),
    familyName: z.string().trim().min(2).max(160).optional(),
    governorate: OptionalText(100),
    district: OptionalText(100),
    addressLine: OptionalText(300),
    primaryPhoneRaw: OptionalText(40),
    notes: OptionalText(1000),
  })
  .refine((val) => Object.keys(val).some((k) => k !== 'version'), {
    message: 'يجب إرسال حقل واحد على الأقل للتحديث',
  });
export type UpdateFamilyInput = z.infer<typeof UpdateFamilySchema>;

export const ListFamiliesQuerySchema = CursorPaginationQuerySchema.extend({
  search: z.string().trim().max(120).optional(),
  status: z.enum(RECORD_STATUSES).optional(),
  governorate: z.string().trim().max(100).optional(),
});
export type ListFamiliesQuery = z.infer<typeof ListFamiliesQuerySchema>;

export const AddFamilyMemberSchema = z.strictObject({
  beneficiaryId: UuidSchema,
  relationshipType: z.enum(RELATIONSHIP_TYPES),
  transferIfAlreadyMember: z.boolean().default(false),
  transferReason: z.string().trim().max(300).optional(),
  replaceExistingHead: z.boolean().default(false),
});
export type AddFamilyMemberInput = z.infer<typeof AddFamilyMemberSchema>;

export const UpdateFamilyMembershipSchema = z.strictObject({
  relationshipType: z.enum(RELATIONSHIP_TYPES),
  replaceExistingHead: z.boolean().default(false),
});
export type UpdateFamilyMembershipInput = z.infer<typeof UpdateFamilyMembershipSchema>;

export const EndFamilyMembershipSchema = z.strictObject({
  reason: z.string().trim().min(3, 'يُرجى توضيح سبب إنهاء العضوية').max(300),
  allowHeadlessFamily: z.boolean().default(false),
});
export type EndFamilyMembershipInput = z.infer<typeof EndFamilyMembershipSchema>;

export const ListDuplicateCandidatesQuerySchema = CursorPaginationQuerySchema.extend({
  status: z.enum(DUPLICATE_REVIEW_STATUSES).optional(),
  confidenceLevel: z.enum(DUPLICATE_CONFIDENCE_LEVELS).optional(),
  beneficiaryId: UuidSchema.optional(),
});
export type ListDuplicateCandidatesQuery = z.infer<typeof ListDuplicateCandidatesQuerySchema>;

export const ReviewDuplicateCandidateSchema = z
  .strictObject({
    decision: z.enum(['CONFIRMED_DUPLICATE', 'DISMISSED', 'DEFERRED']),
    reviewNote: z.string().trim().max(500).optional(),
    expectedStatus: z.enum(DUPLICATE_REVIEW_STATUSES).optional(),
    expectedUpdatedAt: z.iso.datetime({ offset: true }).optional(),
  })
  .superRefine((val, ctx) => {
    if (
      (val.decision === 'CONFIRMED_DUPLICATE' || val.decision === 'DISMISSED') &&
      (!val.reviewNote || val.reviewNote.trim().length < 3)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['reviewNote'],
        message: 'يجب إدخال ملاحظة مراجعة (3 أحرف على الأقل) عند التأكيد أو رفض التطابق',
      });
    }
    if (
      (val.expectedStatus === 'CONFIRMED_DUPLICATE' || val.expectedStatus === 'DISMISSED') &&
      !val.expectedUpdatedAt
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['expectedUpdatedAt'],
        message: 'يجب إرسال توقيت آخر تحديث عند تعديل قرار مراجعة نهائي مسبق',
      });
    }
  });
export type ReviewDuplicateCandidateInput = z.infer<typeof ReviewDuplicateCandidateSchema>;

export interface MatchReason {
  code: string;
  labelAr: string;
  weight: number;
  detail: string;
}

export interface FamilySummaryRef {
  id: string;
  familyCode: string;
  familyName: string;
}

export interface BeneficiarySummaryDto {
  id: string;
  fileNumber: string;
  fullNameRaw: string;
  gender: Gender;
  dateOfBirth: string | null;
  nationalIdType: NationalIdType | null;
  nationalIdRaw: string | null;
  phoneRaw: string | null;
  governorate: string | null;
  district: string | null;
  status: RecordStatus;
  version: number;
  currentFamily: (FamilySummaryRef & { relationshipType: RelationshipType }) | null;
  createdAt: string;
  updatedAt: string;
}

export interface FamilyMembershipHistoryItemDto {
  id: string;
  familyId: string;
  familyCode: string;
  familyName: string;
  beneficiaryId: string;
  beneficiaryFileNumber: string;
  beneficiaryFullNameRaw: string;
  relationshipType: RelationshipType;
  isCurrent: boolean;
  joinedAt: string;
  leftAt: string | null;
  leaveReason: string | null;
}

export interface DuplicateCandidateSummaryDto {
  id: string;
  beneficiaryAId: string;
  beneficiaryBId: string;
  beneficiaryA: {
    id: string;
    fileNumber: string;
    fullNameRaw: string;
    dateOfBirth: string | null;
    nationalIdType: NationalIdType | null;
    nationalIdRaw: string | null;
    phoneRaw: string | null;
    governorate: string | null;
    status: RecordStatus;
  };
  beneficiaryB: {
    id: string;
    fileNumber: string;
    fullNameRaw: string;
    dateOfBirth: string | null;
    nationalIdType: NationalIdType | null;
    nationalIdRaw: string | null;
    phoneRaw: string | null;
    governorate: string | null;
    status: RecordStatus;
  };
  confidenceScore: number;
  confidenceLevel: DuplicateConfidenceLevel;
  matchReasons: MatchReason[];
  status: DuplicateReviewStatus;
  reviewNote: string | null;
  reviewedByEmail: string | null;
  reviewedAt: string | null;
  detectedAt: string;
  updatedAt: string;
  /** Hard invariant: duplicate candidates NEVER trigger automatic merging or deletion. */
  autoActionAllowed: false;
}

export interface BeneficiaryDetailDto extends BeneficiarySummaryDto {
  firstName: string;
  fatherName: string;
  grandfatherName: string | null;
  familyName: string;
  fullNameNormalized: string;
  fullNameFuzzyKey: string;
  alternatePhoneRaw: string | null;
  addressLine: string | null;
  notes: string | null;
  archivedAt: string | null;
  archiveReason: string | null;
  membershipHistory: FamilyMembershipHistoryItemDto[];
  duplicateCandidates: DuplicateCandidateSummaryDto[];
}

export interface CreateBeneficiaryResponseDto {
  beneficiary: BeneficiaryDetailDto;
  potentialDuplicatesCount: number;
}

export interface FamilySummaryDto {
  id: string;
  familyCode: string;
  familyName: string;
  governorate: string | null;
  district: string | null;
  primaryPhoneRaw: string | null;
  status: RecordStatus;
  version: number;
  headBeneficiary: {
    id: string;
    fileNumber: string;
    fullNameRaw: string;
  } | null;
  activeMemberCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface FamilyDetailDto extends FamilySummaryDto {
  addressLine: string | null;
  notes: string | null;
  archivedAt: string | null;
  archiveReason: string | null;
  activeMembers: FamilyMembershipHistoryItemDto[];
  pastMembers: FamilyMembershipHistoryItemDto[];
}

export interface Phase2OverviewCountsDto {
  activeBeneficiaries: number;
  activeFamilies: number;
  pendingDuplicateCandidates: number;
}
