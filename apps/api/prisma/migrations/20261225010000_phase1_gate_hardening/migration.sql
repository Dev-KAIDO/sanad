-- SANAD Phase 1 Gate Hardening Migration
-- 1. Session revocation versioning & password change timestamp on users
-- 2. Database-level append-only immutability triggers on audit_logs
-- 3. Keyset pagination composite indexes (created_at DESC, id DESC) + action prefix pattern index

-- 1. Users session revocation columns
ALTER TABLE "users"
  ADD COLUMN "session_version" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "password_changed_at" TIMESTAMPTZ(6);

ALTER TABLE "users"
  ADD CONSTRAINT "chk_users_session_version_positive" CHECK ("session_version" >= 1);

-- 2. Database-level append-only protection for audit_logs
-- Blocks UPDATE, DELETE, and TRUNCATE regardless of application bugs or SQL role misconfiguration.
-- NOTE: A PostgreSQL superuser or the table owner can still drop/disable triggers.
-- Production deployments MUST run the API as a non-owner least-privilege role (see
-- infrastructure/docker/postgres/02-audit-least-privilege.sql) and forward audit events externally.
CREATE OR REPLACE FUNCTION "prevent_audit_log_mutation"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only; % operations are prohibited', TG_OP
    USING ERRCODE = '42501';
END;
$$;

CREATE TRIGGER "trg_audit_logs_no_update_delete"
  BEFORE UPDATE OR DELETE ON "audit_logs"
  FOR EACH ROW
  EXECUTE FUNCTION "prevent_audit_log_mutation"();

CREATE TRIGGER "trg_audit_logs_no_truncate"
  BEFORE TRUNCATE ON "audit_logs"
  FOR EACH STATEMENT
  EXECUTE FUNCTION "prevent_audit_log_mutation"();

-- 3. Keyset (cursor) pagination composite indexes matching ORDER BY created_at DESC, id DESC
DROP INDEX IF EXISTS "idx_users_created_at_desc";
CREATE INDEX "idx_users_created_id_desc"
  ON "users"("created_at" DESC, "id" DESC);

DROP INDEX IF EXISTS "idx_audit_logs_created_at_desc";
DROP INDEX IF EXISTS "idx_audit_logs_actor_created_desc";
DROP INDEX IF EXISTS "idx_audit_logs_entity_created_desc";
DROP INDEX IF EXISTS "idx_audit_logs_action_created_desc";

CREATE INDEX "idx_audit_logs_created_id_desc"
  ON "audit_logs"("created_at" DESC, "id" DESC);

CREATE INDEX "idx_audit_logs_actor_created_id_desc"
  ON "audit_logs"("actor_user_id", "created_at" DESC, "id" DESC);

CREATE INDEX "idx_audit_logs_entity_created_id_desc"
  ON "audit_logs"("entity_type", "entity_id", "created_at" DESC, "id" DESC);

CREATE INDEX "idx_audit_logs_action_created_id_desc"
  ON "audit_logs"("action" varchar_pattern_ops, "created_at" DESC, "id" DESC);
