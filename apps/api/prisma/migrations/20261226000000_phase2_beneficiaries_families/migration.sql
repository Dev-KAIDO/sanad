-- SANAD Phase 2 Migration: Beneficiaries, Families, History-Preserving Memberships & Duplicate Review
-- Target: PostgreSQL 18+

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- CreateEnums
CREATE TYPE "record_status" AS ENUM ('ACTIVE', 'ARCHIVED');
CREATE TYPE "gender" AS ENUM ('MALE', 'FEMALE', 'UNKNOWN');
CREATE TYPE "national_id_type" AS ENUM ('NATIONAL_ID', 'PASSPORT', 'REFUGEE_CARD', 'CIVIL_REGISTRY', 'OTHER');
CREATE TYPE "relationship_type" AS ENUM (
  'HEAD', 'SPOUSE', 'SON', 'DAUGHTER', 'FATHER', 'MOTHER',
  'BROTHER', 'SISTER', 'GRANDPARENT', 'GRANDCHILD', 'DEPENDENT', 'OTHER'
);
CREATE TYPE "duplicate_confidence_level" AS ENUM ('LOW', 'MEDIUM', 'HIGH');
CREATE TYPE "duplicate_review_status" AS ENUM ('PENDING', 'CONFIRMED_DUPLICATE', 'DISMISSED', 'DEFERRED');

-- Sequences for human-readable stable case codes
CREATE SEQUENCE "beneficiary_file_number_seq" START WITH 100001 INCREMENT BY 1 NO CYCLE;
CREATE SEQUENCE "family_code_seq" START WITH 100001 INCREMENT BY 1 NO CYCLE;

-- CreateTable: beneficiaries
CREATE TABLE "beneficiaries" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "file_number" VARCHAR(32) NOT NULL,
    "first_name" VARCHAR(80) NOT NULL,
    "father_name" VARCHAR(80) NOT NULL,
    "grandfather_name" VARCHAR(80),
    "family_name" VARCHAR(80) NOT NULL,
    "full_name_raw" VARCHAR(340) NOT NULL,
    "full_name_normalized" VARCHAR(340) NOT NULL,
    "full_name_fuzzy_key" VARCHAR(340) NOT NULL,
    "gender" "gender" NOT NULL DEFAULT 'UNKNOWN',
    "date_of_birth" DATE,
    "national_id_type" "national_id_type",
    "national_id_raw" VARCHAR(64),
    "national_id_normalized" VARCHAR(64),
    "phone_raw" VARCHAR(40),
    "phone_normalized" VARCHAR(32),
    "alternate_phone_raw" VARCHAR(40),
    "alternate_phone_normalized" VARCHAR(32),
    "governorate" VARCHAR(100),
    "district" VARCHAR(100),
    "address_line" VARCHAR(300),
    "notes" VARCHAR(1000),
    "status" "record_status" NOT NULL DEFAULT 'ACTIVE',
    "version" INTEGER NOT NULL DEFAULT 1,
    "archived_at" TIMESTAMPTZ(6),
    "archived_by_id" UUID,
    "archive_reason" VARCHAR(300),
    "created_by_id" UUID,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "beneficiaries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_beneficiaries_version_positive" CHECK ("version" >= 1),
    CONSTRAINT "chk_beneficiaries_archive_consistent" CHECK ("status" <> 'ARCHIVED' OR "archived_at" IS NOT NULL),
    CONSTRAINT "chk_beneficiaries_id_pair" CHECK (("national_id_type" IS NULL) = ("national_id_raw" IS NULL))
);

-- CreateTable: families
CREATE TABLE "families" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "family_code" VARCHAR(32) NOT NULL,
    "family_name" VARCHAR(160) NOT NULL,
    "family_name_normalized" VARCHAR(160) NOT NULL,
    "head_beneficiary_id" UUID,
    "governorate" VARCHAR(100),
    "district" VARCHAR(100),
    "address_line" VARCHAR(300),
    "primary_phone_raw" VARCHAR(40),
    "primary_phone_normalized" VARCHAR(32),
    "notes" VARCHAR(1000),
    "status" "record_status" NOT NULL DEFAULT 'ACTIVE',
    "version" INTEGER NOT NULL DEFAULT 1,
    "archived_at" TIMESTAMPTZ(6),
    "archived_by_id" UUID,
    "archive_reason" VARCHAR(300),
    "created_by_id" UUID,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "families_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_families_version_positive" CHECK ("version" >= 1),
    CONSTRAINT "chk_families_archive_consistent" CHECK ("status" <> 'ARCHIVED' OR "archived_at" IS NOT NULL)
);

-- CreateTable: family_memberships
CREATE TABLE "family_memberships" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "family_id" UUID NOT NULL,
    "beneficiary_id" UUID NOT NULL,
    "relationship_type" "relationship_type" NOT NULL,
    "is_current" BOOLEAN NOT NULL DEFAULT true,
    "joined_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "left_at" TIMESTAMPTZ(6),
    "leave_reason" VARCHAR(300),
    "added_by_id" UUID,
    "ended_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "family_memberships_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_family_memberships_end_consistent" CHECK ("is_current" = true OR "left_at" IS NOT NULL)
);

-- CreateTable: duplicate_candidates
CREATE TABLE "duplicate_candidates" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "beneficiary_a_id" UUID NOT NULL,
    "beneficiary_b_id" UUID NOT NULL,
    "confidence_score" INTEGER NOT NULL,
    "confidence_level" "duplicate_confidence_level" NOT NULL,
    "match_reasons" JSONB NOT NULL,
    "status" "duplicate_review_status" NOT NULL DEFAULT 'PENDING',
    "review_note" VARCHAR(500),
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMPTZ(6),
    "detected_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "duplicate_candidates_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_duplicate_pair_ordered" CHECK ("beneficiary_a_id" < "beneficiary_b_id"),
    CONSTRAINT "chk_duplicate_score_range" CHECK ("confidence_score" >= 0 AND "confidence_score" <= 100)
);

-- Unique & standard indexes
CREATE UNIQUE INDEX "beneficiaries_file_number_key" ON "beneficiaries"("file_number");
CREATE UNIQUE INDEX "uq_beneficiaries_active_national_id"
  ON "beneficiaries"("national_id_type", "national_id_normalized")
  WHERE "national_id_normalized" IS NOT NULL AND "status" = 'ACTIVE';
CREATE INDEX "idx_beneficiaries_created_id_desc" ON "beneficiaries"("created_at" DESC, "id" DESC);
CREATE INDEX "idx_beneficiaries_status_created_id_desc" ON "beneficiaries"("status", "created_at" DESC, "id" DESC);
CREATE INDEX "idx_beneficiaries_phone_norm" ON "beneficiaries"("phone_normalized") WHERE "phone_normalized" IS NOT NULL;
CREATE INDEX "idx_beneficiaries_alt_phone_norm" ON "beneficiaries"("alternate_phone_normalized") WHERE "alternate_phone_normalized" IS NOT NULL;
CREATE INDEX "idx_beneficiaries_dob" ON "beneficiaries"("date_of_birth") WHERE "date_of_birth" IS NOT NULL;
CREATE INDEX "idx_beneficiaries_governorate" ON "beneficiaries"("governorate");
CREATE INDEX "idx_beneficiaries_name_norm_trgm" ON "beneficiaries" USING GIN ("full_name_normalized" gin_trgm_ops);
CREATE INDEX "idx_beneficiaries_name_fuzzy_trgm" ON "beneficiaries" USING GIN ("full_name_fuzzy_key" gin_trgm_ops);
CREATE INDEX "idx_beneficiaries_national_id_norm" ON "beneficiaries"("national_id_normalized") WHERE "national_id_normalized" IS NOT NULL;

CREATE UNIQUE INDEX "families_family_code_key" ON "families"("family_code");
CREATE INDEX "idx_families_created_id_desc" ON "families"("created_at" DESC, "id" DESC);
CREATE INDEX "idx_families_status_created_id_desc" ON "families"("status", "created_at" DESC, "id" DESC);
CREATE INDEX "idx_families_head_beneficiary_id" ON "families"("head_beneficiary_id");
CREATE INDEX "idx_families_governorate" ON "families"("governorate");
CREATE INDEX "idx_families_name_norm_trgm" ON "families" USING GIN ("family_name_normalized" gin_trgm_ops);

CREATE INDEX "idx_family_memberships_family_current" ON "family_memberships"("family_id", "is_current");
CREATE INDEX "idx_family_memberships_beneficiary_current" ON "family_memberships"("beneficiary_id", "is_current");
CREATE INDEX "idx_family_memberships_beneficiary_history" ON "family_memberships"("beneficiary_id", "joined_at" DESC);
-- Hard invariants: one current family per beneficiary & at most one current HEAD per family
CREATE UNIQUE INDEX "uq_family_memberships_current_beneficiary"
  ON "family_memberships"("beneficiary_id")
  WHERE "is_current" = true;
CREATE UNIQUE INDEX "uq_family_memberships_current_head"
  ON "family_memberships"("family_id")
  WHERE "is_current" = true AND "relationship_type" = 'HEAD';

CREATE UNIQUE INDEX "uq_duplicate_candidates_pair" ON "duplicate_candidates"("beneficiary_a_id", "beneficiary_b_id");
CREATE INDEX "idx_dup_candidates_status_score_id_desc" ON "duplicate_candidates"("status", "confidence_score" DESC, "id" DESC);
CREATE INDEX "idx_dup_candidates_a" ON "duplicate_candidates"("beneficiary_a_id");
CREATE INDEX "idx_dup_candidates_b" ON "duplicate_candidates"("beneficiary_b_id");
CREATE INDEX "idx_dup_candidates_detected_id_desc" ON "duplicate_candidates"("detected_at" DESC, "id" DESC);

-- Foreign keys
ALTER TABLE "beneficiaries" ADD CONSTRAINT "beneficiaries_created_by_id_fkey"
  FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "beneficiaries" ADD CONSTRAINT "beneficiaries_updated_by_id_fkey"
  FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "beneficiaries" ADD CONSTRAINT "beneficiaries_archived_by_id_fkey"
  FOREIGN KEY ("archived_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "families" ADD CONSTRAINT "families_head_beneficiary_id_fkey"
  FOREIGN KEY ("head_beneficiary_id") REFERENCES "beneficiaries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "families" ADD CONSTRAINT "families_created_by_id_fkey"
  FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "families" ADD CONSTRAINT "families_updated_by_id_fkey"
  FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "families" ADD CONSTRAINT "families_archived_by_id_fkey"
  FOREIGN KEY ("archived_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "family_memberships" ADD CONSTRAINT "family_memberships_family_id_fkey"
  FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "family_memberships" ADD CONSTRAINT "family_memberships_beneficiary_id_fkey"
  FOREIGN KEY ("beneficiary_id") REFERENCES "beneficiaries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "family_memberships" ADD CONSTRAINT "family_memberships_added_by_id_fkey"
  FOREIGN KEY ("added_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "family_memberships" ADD CONSTRAINT "family_memberships_ended_by_id_fkey"
  FOREIGN KEY ("ended_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "duplicate_candidates" ADD CONSTRAINT "duplicate_candidates_beneficiary_a_id_fkey"
  FOREIGN KEY ("beneficiary_a_id") REFERENCES "beneficiaries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "duplicate_candidates" ADD CONSTRAINT "duplicate_candidates_beneficiary_b_id_fkey"
  FOREIGN KEY ("beneficiary_b_id") REFERENCES "beneficiaries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "duplicate_candidates" ADD CONSTRAINT "duplicate_candidates_reviewed_by_id_fkey"
  FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
