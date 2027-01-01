import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const ownerUrl = process.env['DATABASE_URL'];
const runtimePassword = process.env['SANAD_RUNTIME_PASSWORD'];

if (!ownerUrl || !runtimePassword) {
  console.error('DATABASE_URL and SANAD_RUNTIME_PASSWORD are required.');
  process.exit(1);
}

// Validate identifier-safe password before interpolating into CREATE ROLE DDL.
if (/['";\\]/.test(runtimePassword)) {
  console.error('SANAD_RUNTIME_PASSWORD contains disallowed DDL characters.');
  process.exit(1);
}

const rootDir = process.cwd();
const initExtensionsSql = fs.readFileSync(
  path.join(rootDir, 'infrastructure', 'docker', 'postgres', 'init-extensions.sql'),
  'utf8',
);
const leastPrivilegeSql = fs.readFileSync(
  path.join(rootDir, 'infrastructure', 'docker', 'postgres', '02-audit-least-privilege.sql'),
  'utf8',
);

const client = new pg.Client({ connectionString: ownerUrl });
await client.connect();

try {
  await client.query(initExtensionsSql);

  const roleCheck = await client.query("SELECT 1 FROM pg_roles WHERE rolname = 'sanad_runtime'");
  if (roleCheck.rowCount === 0) {
    await client.query(`CREATE ROLE sanad_runtime LOGIN PASSWORD '${runtimePassword}';`);
  }

  await client.query('GRANT USAGE ON SCHEMA public TO sanad_runtime;');
  await client.query(
    'GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO sanad_runtime;',
  );
  await client.query('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO sanad_runtime;');
  await client.query(
    'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO sanad_runtime;',
  );
  await client.query(
    'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO sanad_runtime;',
  );
  await client.query(leastPrivilegeSql);

  const { rows } = await client.query(
    "SELECT privilege_type FROM information_schema.role_table_grants WHERE grantee = 'sanad_runtime' AND table_name = 'audit_logs' ORDER BY privilege_type;",
  );
  const privs = rows.map((r) => r.privilege_type);
  if (JSON.stringify(privs) !== JSON.stringify(['INSERT', 'SELECT'])) {
    throw new Error(`Unexpected sanad_runtime privileges on audit_logs: ${privs.join(',')}`);
  }

  // Verify actual Arabic pg_trgm behavior (never trust locale string alone).
  const localeRes = await client.query(`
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
  const probeRes = await client.query(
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

  // Verify the append-only trigger blocks UPDATE, DELETE, and TRUNCATE even for the table owner.
  const inserted = await client.query(
    "INSERT INTO audit_logs (action, entity_type, entity_id) VALUES ('ci.trigger_probe', 'system', '1') RETURNING id;",
  );
  const probeId = inserted.rows[0].id;

  const blockedOps = [
    ['UPDATE', "UPDATE audit_logs SET action = 'tampered' WHERE id = $1", [probeId]],
    ['DELETE', 'DELETE FROM audit_logs WHERE id = $1', [probeId]],
    ['TRUNCATE', 'TRUNCATE TABLE audit_logs', []],
  ];

  for (const [op, sql, params] of blockedOps) {
    try {
      await client.query(sql, params);
      throw new Error(`Expected ${op} on audit_logs to be blocked by trigger`);
    } catch (err) {
      if (err?.code !== '42501') {
        throw err;
      }
    }
  }

  console.log(
    'Verified sanad_runtime audit_logs privileges (INSERT, SELECT) and owner trigger enforcement (42501).',
  );
} finally {
  await client.end();
}
