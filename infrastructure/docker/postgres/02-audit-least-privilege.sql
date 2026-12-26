-- SANAD Production / Hardened Dev Least-Privilege Role Script for audit_logs
-- Run this as the migration owner / superuser AFTER migrations have created audit_logs,
-- when the runtime API uses a separate non-owner database role (e.g., sanad_runtime).
--
-- Usage example:
--   CREATE ROLE sanad_runtime LOGIN PASSWORD '<strong-secret>';
--   GRANT USAGE ON SCHEMA public TO sanad_runtime;
--   GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO sanad_runtime;
--   GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO sanad_runtime;
--   REVOKE UPDATE, DELETE, TRUNCATE ON TABLE audit_logs FROM sanad_runtime;
--   ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO sanad_runtime;
--   ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO sanad_runtime;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sanad_runtime') THEN
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO "sanad_runtime";
    REVOKE UPDATE, DELETE, TRUNCATE ON TABLE "audit_logs" FROM "sanad_runtime";
    GRANT SELECT, INSERT ON TABLE "audit_logs" TO "sanad_runtime";
  END IF;
END;
$$;
