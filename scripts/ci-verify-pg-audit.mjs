import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { provisionRuntimeRole } from './bootstrap-runtime-role.mjs';

const ownerUrl = process.env['DATABASE_URL'];
const runtimeUser = process.env['SANAD_RUNTIME_USER'] || 'sanad_runtime';
const runtimePassword = process.env['SANAD_RUNTIME_PASSWORD'];

if (!ownerUrl || !runtimePassword) {
  console.error('DATABASE_URL and SANAD_RUNTIME_PASSWORD are required.');
  process.exit(1);
}

function buildRuntimeUrl(baseUrl, user, password) {
  const parsed = new URL(baseUrl);
  parsed.username = user;
  parsed.password = password;
  return parsed.toString();
}

const rootDir = process.cwd();
const initExtensionsSql = fs.readFileSync(
  path.join(rootDir, 'infrastructure', 'docker', 'postgres', 'init-extensions.sql'),
  'utf8',
);

const ownerClient = new pg.Client({ connectionString: ownerUrl });
await ownerClient.connect();

let probeId;
try {
  await ownerClient.query(initExtensionsSql);
  await ownerClient.end();

  await provisionRuntimeRole({ ownerUrl, runtimeUser, runtimePassword, rootDir });

  const verifyOwner = new pg.Client({ connectionString: ownerUrl });
  await verifyOwner.connect();
  try {
    // 1. Verify runtime role attributes are strictly least-privilege.
    const roleAttrRes = await verifyOwner.query(
      `SELECT rolcanlogin, rolsuper, rolcreatedb, rolcreaterole, rolbypassrls, rolreplication, rolinherit
       FROM pg_roles WHERE rolname = $1`,
      [runtimeUser],
    );
    const attrs = roleAttrRes.rows[0];
    if (
      !attrs ||
      !attrs.rolcanlogin ||
      attrs.rolsuper ||
      attrs.rolcreatedb ||
      attrs.rolcreaterole ||
      attrs.rolbypassrls ||
      attrs.rolreplication ||
      attrs.rolinherit
    ) {
      throw new Error(`Unsafe role attributes for ${runtimeUser}: ${JSON.stringify(attrs)}`);
    }

    // 2. Verify runtime role does NOT own the database, public schema, or any table/sequence.
    const ownedDb = await verifyOwner.query(
      `SELECT 1 FROM pg_database d JOIN pg_roles r ON r.oid = d.datdba
       WHERE d.datname = current_database() AND r.rolname = $1`,
      [runtimeUser],
    );
    if (ownedDb.rowCount !== 0) {
      throw new Error(`${runtimeUser} must not own the database.`);
    }

    const ownedSchema = await verifyOwner.query(
      `SELECT 1 FROM pg_namespace n JOIN pg_roles r ON r.oid = n.nspowner
       WHERE n.nspname = 'public' AND r.rolname = $1`,
      [runtimeUser],
    );
    if (ownedSchema.rowCount !== 0) {
      throw new Error(`${runtimeUser} must not own schema public.`);
    }

    const ownedObjects = await verifyOwner.query(
      `SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public' AND tableowner = $1
       UNION ALL
       SELECT sequencename AS name FROM pg_sequences WHERE schemaname = 'public' AND sequenceowner = $1`,
      [runtimeUser],
    );
    if (ownedObjects.rowCount !== 0) {
      throw new Error(
        `${runtimeUser} must not own public objects: ${ownedObjects.rows.map((r) => r.name).join(',')}`,
      );
    }

    // 3. Verify exact table grants on audit_logs.
    const { rows } = await verifyOwner.query(
      `SELECT privilege_type FROM information_schema.role_table_grants
       WHERE grantee = $1 AND table_name = 'audit_logs' ORDER BY privilege_type`,
      [runtimeUser],
    );
    const privs = rows.map((r) => r.privilege_type);
    if (JSON.stringify(privs) !== JSON.stringify(['INSERT', 'SELECT'])) {
      throw new Error(`Unexpected ${runtimeUser} privileges on audit_logs: ${privs.join(',')}`);
    }

    // 4. Verify actual Arabic pg_trgm behavior (never trust locale string alone).
    const localeRes = await verifyOwner.query(`
      SELECT
        d.datcollate,
        d.datctype,
        d.datlocprovider::text AS datlocprovider,
        d.datlocale,
        EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_trgm') AS has_pg_trgm
      FROM pg_database d
      WHERE d.datname = current_database()
    `);
    const localeRow = localeRes.rows[0];
    if (!localeRow?.has_pg_trgm) {
      throw new Error('pg_trgm extension is missing after migrations.');
    }
    const probeRes = await verifyOwner.query(
      `SELECT
         COALESCE(cardinality(show_trgm($1::text)), 0)::int AS trigram_count,
         similarity($1::text, $2::text)::float8 AS similarity_score`,
      ['عبدالرحمن محمود الزعبي', 'عبد الرحمن محمود الزعبي'],
    );
    const probe = probeRes.rows[0];
    if (!probe || probe.trigram_count < 5 || probe.similarity_score < 0.5) {
      throw new Error(
        `Arabic pg_trgm behavioral check failed: ${JSON.stringify({ localeRow, probe })}`,
      );
    }
    console.log(
      `Verified Arabic pg_trgm behavior: datctype=${localeRow.datctype}, datlocprovider=${localeRow.datlocprovider}, datlocale=${localeRow.datlocale ?? 'none'}, trigrams=${probe.trigram_count}, similarity=${probe.similarity_score}.`,
    );

    // 5. Verify append-only trigger blocks UPDATE, DELETE, and TRUNCATE even for the table owner.
    const inserted = await verifyOwner.query(
      "INSERT INTO audit_logs (action, entity_type, entity_id) VALUES ('ci.trigger_probe', 'system', '1') RETURNING id;",
    );
    probeId = inserted.rows[0].id;

    const ownerBlockedOps = [
      ['UPDATE', "UPDATE audit_logs SET action = 'tampered' WHERE id = $1", [probeId]],
      ['DELETE', 'DELETE FROM audit_logs WHERE id = $1', [probeId]],
      ['TRUNCATE', 'TRUNCATE TABLE audit_logs', []],
    ];
    for (const [op, sql, params] of ownerBlockedOps) {
      try {
        await verifyOwner.query(sql, params);
        throw new Error(`Expected owner ${op} on audit_logs to be blocked by trigger`);
      } catch (err) {
        if (err?.code !== '42501') {
          throw err;
        }
      }
    }
  } finally {
    await verifyOwner.end();
  }

  // 6. Verify direct denials when connected AS sanad_runtime itself.
  const runtimeClient = new pg.Client({
    connectionString: buildRuntimeUrl(ownerUrl, runtimeUser, runtimePassword),
  });
  await runtimeClient.connect();
  try {
    const readBack = await runtimeClient.query('SELECT id FROM audit_logs WHERE id = $1', [
      probeId,
    ]);
    if (readBack.rowCount !== 1) {
      throw new Error(`${runtimeUser} failed to SELECT from audit_logs.`);
    }
    const runtimeBlockedOps = [
      ['UPDATE audit_logs', "UPDATE audit_logs SET action = 'tampered' WHERE id = $1", [probeId]],
      ['DELETE audit_logs', 'DELETE FROM audit_logs WHERE id = $1', [probeId]],
      ['TRUNCATE audit_logs', 'TRUNCATE TABLE audit_logs', []],
      ['CREATE TABLE', 'CREATE TABLE public.runtime_ddl_probe (id integer)', []],
      [
        'DROP TRIGGER update/delete',
        'DROP TRIGGER trg_audit_logs_no_update_delete ON public.audit_logs',
        [],
      ],
      ['DROP TRIGGER truncate', 'DROP TRIGGER trg_audit_logs_no_truncate ON public.audit_logs', []],
    ];
    for (const [label, sql, params] of runtimeBlockedOps) {
      try {
        await runtimeClient.query(sql, params);
        throw new Error(`Expected ${runtimeUser} ${label} to be rejected (42501)`);
      } catch (err) {
        if (err?.code !== '42501') {
          throw err;
        }
      }
    }
  } finally {
    await runtimeClient.end();
  }

  console.log(
    `Verified ${runtimeUser} non-owner attributes, audit_logs privileges (INSERT, SELECT), DDL/trigger denials (42501), and owner trigger enforcement (42501).`,
  );
} catch (err) {
  const msg = err instanceof Error ? err.message : String(err);
  console.error(runtimePassword ? msg.split(runtimePassword).join('[REDACTED]') : msg);
  process.exitCode = 1;
} finally {
  await ownerClient.end().catch(() => {});
}
