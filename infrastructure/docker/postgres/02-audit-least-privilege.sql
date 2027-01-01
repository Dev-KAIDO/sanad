-- SANAD Production / Hardened Dev Least-Privilege Role Script for audit_logs
-- Executed after migrations create tables/sequences (automatically by Compose db-init
-- via scripts/bootstrap-runtime-role.mjs, or manually in standalone deployments).
--
-- Usage example (replace placeholders via secret manager — never hardcode passwords):
--   CREATE ROLE sanad_runtime WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
--     NOINHERIT NOREPLICATION NOBYPASSRLS PASSWORD '<strong-secret>';
--   REVOKE CREATE ON SCHEMA public FROM sanad_runtime;
--   GRANT USAGE ON SCHEMA public TO sanad_runtime;
--   GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO sanad_runtime;
--   REVOKE TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM sanad_runtime;
--   GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO sanad_runtime;
--   REVOKE UPDATE, DELETE, TRUNCATE ON TABLE audit_logs FROM sanad_runtime;
--   GRANT SELECT, INSERT ON TABLE audit_logs TO sanad_runtime;
--   ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO sanad_runtime;
--   ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO sanad_runtime;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sanad_runtime') THEN
    REVOKE CREATE ON SCHEMA public FROM "sanad_runtime";
    GRANT USAGE ON SCHEMA public TO "sanad_runtime";
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO "sanad_runtime";
    REVOKE TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM "sanad_runtime";
    REVOKE UPDATE, DELETE, TRUNCATE ON TABLE "audit_logs" FROM "sanad_runtime";
    GRANT SELECT, INSERT ON TABLE "audit_logs" TO "sanad_runtime";
  END IF;
END;
$$;
