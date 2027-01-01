import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import pg from 'pg';

const ROLE_NAME_RE = /^[a-z_][a-z0-9_]{2,40}$/;

function sanitizeError(err, secret) {
  const message = err instanceof Error ? err.message : String(err);
  return secret ? message.split(secret).join('[REDACTED]') : message;
}

export async function provisionRuntimeRole({
  ownerUrl,
  runtimeUser = 'sanad_runtime',
  runtimePassword,
  rootDir = process.cwd(),
}) {
  if (!ownerUrl || !runtimePassword) {
    throw new Error('DATABASE_URL and SANAD_RUNTIME_PASSWORD are required.');
  }
  if (!ROLE_NAME_RE.test(runtimeUser)) {
    throw new Error(
      'SANAD_RUNTIME_USER must match /^[a-z_][a-z0-9_]{2,40}$/ (lowercase letters, digits, underscore).',
    );
  }
  if (runtimePassword.startsWith('REPLACE_WITH_')) {
    throw new Error('Refusing to provision runtime role with placeholder SANAD_RUNTIME_PASSWORD.');
  }
  if (runtimePassword.length < 16) {
    throw new Error('SANAD_RUNTIME_PASSWORD must be at least 16 characters.');
  }

  let ownerUsername;
  try {
    ownerUsername = decodeURIComponent(new URL(ownerUrl).username);
  } catch {
    throw new Error('DATABASE_URL is not a valid connection URL.');
  }
  if (ownerUsername && ownerUsername === runtimeUser) {
    throw new Error(
      `SANAD_RUNTIME_USER (${runtimeUser}) must be distinct from the owner/migration user (${ownerUsername}).`,
    );
  }

  const leastPrivilegeSql = fs.readFileSync(
    path.join(rootDir, 'infrastructure', 'docker', 'postgres', '02-audit-least-privilege.sql'),
    'utf8',
  );

  const client = new pg.Client({ connectionString: ownerUrl });
  await client.connect();

  try {
    const dbNameRes = await client.query('SELECT current_database() AS db_name');
    const dbName = dbNameRes.rows[0].db_name;

    // Use PostgreSQL server-side format('%I'/'%L') so secrets are never interpolated in JS or logged.
    const roleCheck = await client.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [
      runtimeUser,
    ]);
    const ddlAction = roleCheck.rowCount === 0 ? 'CREATE ROLE' : 'ALTER ROLE';
    const roleDdlRes = await client.query(
      `SELECT format('${ddlAction} %I WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS PASSWORD %L', $1::text, $2::text) AS ddl`,
      [runtimeUser, runtimePassword],
    );
    await client.query(roleDdlRes.rows[0].ddl);

    const grantsRes = await client.query(
      `SELECT
         format('GRANT CONNECT ON DATABASE %I TO %I', $1::text, $2::text) AS grant_connect,
         format('REVOKE CREATE ON SCHEMA public FROM %I', $2::text) AS revoke_schema_create,
         format('GRANT USAGE ON SCHEMA public TO %I', $2::text) AS grant_schema_usage,
         format('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO %I', $2::text) AS grant_tables,
         format('REVOKE TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM %I', $2::text) AS revoke_table_ddl,
         format('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO %I', $2::text) AS grant_sequences,
         format('ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO %I', $2::text) AS default_tables,
         format('ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO %I', $2::text) AS default_sequences,
         format('REVOKE UPDATE, DELETE, TRUNCATE ON TABLE "audit_logs" FROM %I', $2::text) AS revoke_audit_mutations,
         format('GRANT SELECT, INSERT ON TABLE "audit_logs" TO %I', $2::text) AS grant_audit_append`,
      [dbName, runtimeUser],
    );
    const g = grantsRes.rows[0];
    await client.query(g.grant_connect);
    await client.query(g.revoke_schema_create);
    await client.query(g.grant_schema_usage);
    await client.query(g.grant_tables);
    await client.query(g.revoke_table_ddl);
    await client.query(g.grant_sequences);
    await client.query(g.default_tables);
    await client.query(g.default_sequences);

    // Apply canonical audit_logs least-privilege script when role name is the default sanad_runtime.
    if (runtimeUser === 'sanad_runtime') {
      await client.query(leastPrivilegeSql);
    } else {
      await client.query(g.revoke_audit_mutations);
      await client.query(g.grant_audit_append);
    }

    console.log(
      `Provisioned least-privilege role ${runtimeUser} (non-owner, non-superuser; audit_logs SELECT/INSERT only).`,
    );
  } catch (err) {
    // Intentionally omit raw error cause so SANAD_RUNTIME_PASSWORD can never leak via stack/cause.
    // eslint-disable-next-line preserve-caught-error
    throw new Error(
      `Failed to provision runtime role ${runtimeUser}: ${sanitizeError(err, runtimePassword)}`,
    );
  } finally {
    await client.end();
  }
}

const isMain =
  Boolean(process.argv[1]) && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  provisionRuntimeRole({
    ownerUrl: process.env['DATABASE_URL'],
    runtimeUser: process.env['SANAD_RUNTIME_USER'] || 'sanad_runtime',
    runtimePassword: process.env['SANAD_RUNTIME_PASSWORD'],
  }).catch((err) => {
    console.error(err instanceof Error ? err.message : 'Runtime role provisioning failed.');
    process.exit(1);
  });
}
