/* global __ENV, __ITER */
import http from 'k6/http';
import { check, sleep } from 'k6';

/**
 * SANAD Phase 2 — Non-Destructive Load Test Script (k6)
 *
 * Usage example (never target production data):
 *   k6 run \
 *     -e BASE_URL=http://localhost:3000/api/v1 \
 *     -e SANAD_EMAIL=admin@sanad.local \
 *     -e SANAD_PASSWORD='<strong-password>' \
 *     -e SCAN_BENEFICIARY_ID='<optional-uuid>' \
 *     -e VUS=10 \
 *     -e DURATION=30s \
 *     scripts/bench/phase2-k6.js
 */

const BASE_URL = (__ENV.BASE_URL || 'http://localhost:3000/api/v1').replace(/\/$/, '');
const EMAIL = __ENV.SANAD_EMAIL;
const PASSWORD = __ENV.SANAD_PASSWORD;
const SCAN_BENEFICIARY_ID = __ENV.SCAN_BENEFICIARY_ID || '';

export const options = {
  vus: Number(__ENV.VUS || 5),
  duration: __ENV.DURATION || '30s',
  thresholds: {
    http_req_failed: ['rate<0.01'],
    'http_req_duration{endpoint:health_ready}': ['p(95)<200'],
    'http_req_duration{endpoint:beneficiaries_list}': ['p(95)<300'],
    'http_req_duration{endpoint:families_list}': ['p(95)<300'],
    'http_req_duration{endpoint:duplicates_list}': ['p(95)<300'],
    'http_req_duration{endpoint:duplicate_scan}': ['p(95)<500'],
  },
};

export function setup() {
  if (!EMAIL || !PASSWORD) {
    throw new Error('SANAD_EMAIL and SANAD_PASSWORD environment variables are required.');
  }

  const loginRes = http.post(
    `${BASE_URL}/auth/login`,
    JSON.stringify({ email: EMAIL, password: PASSWORD }),
    { headers: { 'Content-Type': 'application/json' }, tags: { endpoint: 'login' } },
  );

  check(loginRes, {
    'login returned 200': (r) => r.status === 200,
    'login returned accessToken': (r) => Boolean(r.json('accessToken')),
  });

  return { accessToken: loginRes.json('accessToken') };
}

export default function (data) {
  const headers = {
    Authorization: `Bearer ${data.accessToken}`,
    Accept: 'application/json',
  };

  const readyRes = http.get(`${BASE_URL}/health/ready`, {
    tags: { endpoint: 'health_ready' },
  });
  check(readyRes, { 'health ready 200': (r) => r.status === 200 });

  // Page 1 + cursor page 2 for beneficiaries
  const benPage1 = http.get(`${BASE_URL}/beneficiaries?limit=20`, {
    headers,
    tags: { endpoint: 'beneficiaries_list' },
  });
  check(benPage1, { 'beneficiaries page 1 200': (r) => r.status === 200 });
  const nextCursor = benPage1.json('meta.nextCursor');
  if (nextCursor) {
    const benPage2 = http.get(
      `${BASE_URL}/beneficiaries?limit=20&cursor=${encodeURIComponent(nextCursor)}`,
      { headers, tags: { endpoint: 'beneficiaries_list' } },
    );
    check(benPage2, { 'beneficiaries page 2 200': (r) => r.status === 200 });
  }

  // Arabic normalized search
  const searchRes = http.get(
    `${BASE_URL}/beneficiaries?limit=20&search=${encodeURIComponent('احمد مصطفي')}`,
    { headers, tags: { endpoint: 'beneficiaries_list' } },
  );
  check(searchRes, { 'beneficiaries Arabic search 200': (r) => r.status === 200 });

  const famRes = http.get(`${BASE_URL}/families?limit=20`, {
    headers,
    tags: { endpoint: 'families_list' },
  });
  check(famRes, { 'families list 200': (r) => r.status === 200 });

  const dupRes = http.get(`${BASE_URL}/duplicate-candidates?limit=20`, {
    headers,
    tags: { endpoint: 'duplicates_list' },
  });
  check(dupRes, { 'duplicates list 200': (r) => r.status === 200 });

  // Optional bounded duplicate candidate scan
  if (SCAN_BENEFICIARY_ID && __ITER % 5 === 0) {
    const scanRes = http.post(
      `${BASE_URL}/duplicate-candidates/scan/${SCAN_BENEFICIARY_ID}`,
      null,
      { headers, tags: { endpoint: 'duplicate_scan' } },
    );
    check(scanRes, { 'duplicate scan 200': (r) => r.status === 200 });
  }

  sleep(0.5);
}
