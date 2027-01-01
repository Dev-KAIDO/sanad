import pg from 'pg';

const API_BASE = (process.env['API_BASE_URL'] || 'http://127.0.0.1:3000/api/v1').replace(/\/$/, '');
const WEB_BASE = (process.env['WEB_BASE_URL'] || 'http://127.0.0.1:8080').replace(/\/$/, '');
const UNSUPPORTED_API_BASE = (
  process.env['UNSUPPORTED_API_BASE_URL'] || 'http://127.0.0.1:3002/api/v1'
).replace(/\/$/, '');
const OWNER_URL = process.env['OWNER_DATABASE_URL'];
const RUNTIME_USER = process.env['SANAD_RUNTIME_USER'] || 'sanad_runtime';
const OWNER_USER = process.env['POSTGRES_USER'] || 'sanad_app';
const ADMIN_EMAIL = process.env['BOOTSTRAP_ADMIN_EMAIL'];
const ADMIN_PASSWORD = process.env['BOOTSTRAP_ADMIN_PASSWORD'];

if (!OWNER_URL || !ADMIN_EMAIL || !ADMIN_PASSWORD) {
  console.error(
    'OWNER_DATABASE_URL, BOOTSTRAP_ADMIN_EMAIL, and BOOTSTRAP_ADMIN_PASSWORD are required.',
  );
  process.exit(1);
}

async function assertJson(url, expectedStatus, options = {}) {
  const res = await fetch(url, options);
  const text = await res.text();
  if (res.status !== expectedStatus) {
    throw new Error(`Expected HTTP ${expectedStatus} from ${url}, got ${res.status}: ${text}`);
  }
  return text ? JSON.parse(text) : null;
}

// 1. Supported PostgreSQL readiness via API and Nginx web proxy.
const ready = await assertJson(`${API_BASE}/health/ready`, 200);
if (
  ready.status !== 'ok' ||
  ready.database !== 'connected' ||
  ready.arabicSearch?.status !== 'ok' ||
  ready.arabicSearch?.trigramCount < 5 ||
  ready.arabicSearch?.similarity < 0.5
) {
  throw new Error(`Unexpected /health/ready response: ${JSON.stringify(ready)}`);
}
console.log(
  `[compose-smoke] Supported /health/ready OK (trigrams=${ready.arabicSearch.trigramCount}, similarity=${ready.arabicSearch.similarity}).`,
);

const webHtmlRes = await fetch(`${WEB_BASE}/`);
if (webHtmlRes.status !== 200) {
  throw new Error(`Expected HTTP 200 from web proxy ${WEB_BASE}/, got ${webHtmlRes.status}`);
}
const proxiedReady = await assertJson(`${WEB_BASE}/api/v1/health/ready`, 200);
if (proxiedReady.status !== 'ok') {
  throw new Error(`Unexpected proxied /api/v1/health/ready: ${JSON.stringify(proxiedReady)}`);
}
console.log('[compose-smoke] Nginx web app and /api/v1 proxy OK.');

// 2. Login and exercise normal Phase 2 workflows running under sanad_runtime.
const login = await assertJson(`${API_BASE}/auth/login`, 200, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
});
const authHeaders = {
  Authorization: `Bearer ${login.accessToken}`,
  'Content-Type': 'application/json',
};

const createdBen = await assertJson(`${API_BASE}/beneficiaries`, 201, {
  method: 'POST',
  headers: authHeaders,
  body: JSON.stringify({
    firstName: 'أحمد',
    fatherName: 'مصطفى',
    familyName: 'الأحمد',
    gender: 'MALE',
    governorate: 'دمشق',
  }),
});
const benId = createdBen.beneficiary.id;

const search = await assertJson(
  `${API_BASE}/beneficiaries?search=${encodeURIComponent('احمد مصطفي')}&limit=10`,
  200,
  { headers: { Authorization: authHeaders.Authorization } },
);
if (!search.data.some((r) => r.id === benId)) {
  throw new Error('Normalized Arabic search failed to return newly created beneficiary.');
}

const family = await assertJson(`${API_BASE}/families`, 201, {
  method: 'POST',
  headers: authHeaders,
  body: JSON.stringify({
    familyName: 'أسرة اختبار التشغيل',
    headBeneficiaryId: benId,
    governorate: 'دمشق',
  }),
});
if (!family.id || family.activeMemberCount !== 1) {
  throw new Error(`Unexpected family response: ${JSON.stringify(family)}`);
}

const auditList = await assertJson(
  `${API_BASE}/audit-logs/cursor?action=beneficiary.&limit=10`,
  200,
  {
    headers: { Authorization: authHeaders.Authorization },
  },
);
if (!auditList.data.some((row) => row.action === 'beneficiary.created' && row.entityId === benId)) {
  throw new Error('Missing beneficiary.created entry in audit_logs.');
}
console.log('[compose-smoke] Normal Phase 2 API workflows and audit log append OK.');

// 3. Verify in pg_stat_activity that the live API pool connects ONLY as sanad_runtime (not sanad_app).
const ownerClient = new pg.Client({ connectionString: OWNER_URL });
await ownerClient.connect();
try {
  const activity = await ownerClient.query(
    `SELECT DISTINCT usename
     FROM pg_stat_activity
     WHERE datname = current_database()
       AND pid <> pg_backend_pid()
       AND usename IS NOT NULL`,
  );
  const users = activity.rows.map((r) => r.usename);
  if (!users.includes(RUNTIME_USER)) {
    throw new Error(
      `Expected active API connection from ${RUNTIME_USER}, observed: ${users.join(', ') || 'none'}`,
    );
  }
  if (users.includes(OWNER_USER)) {
    throw new Error(
      `Detected unexpected live connection from owner role ${OWNER_USER}: ${users.join(', ')}`,
    );
  }
  console.log(`[compose-smoke] Live DB sessions verified: [${users.join(', ')}] (owner absent).`);
} finally {
  await ownerClient.end();
}

// 4. Verify unsupported LC_CTYPE=C database is still rejected with HTTP 503 + actionable diagnostic.
const badReadyRes = await fetch(`${UNSUPPORTED_API_BASE}/health/ready`);
if (badReadyRes.status !== 503) {
  throw new Error(
    `Expected HTTP 503 from unsupported-locale /health/ready, got ${badReadyRes.status}`,
  );
}
const badHealth = await assertJson(`${UNSUPPORTED_API_BASE}/health`, 200);
if (
  badHealth.status !== 'degraded' ||
  badHealth.arabicSearch?.status !== 'unsupported' ||
  badHealth.arabicSearch?.trigramCount !== 0 ||
  !badHealth.arabicSearch?.diagnostic
) {
  throw new Error(`Unexpected unsupported-locale /health payload: ${JSON.stringify(badHealth)}`);
}
console.log(
  `[compose-smoke] Unsupported LC_CTYPE=C rejected (ready=503, status=degraded, trigrams=${badHealth.arabicSearch.trigramCount}).`,
);
