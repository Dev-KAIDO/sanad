# SANAD — Performance & Large-Scale Benchmarking Strategy

> **Honesty Rule:** Phase 1 establishes the **architectural guardrails and testing plan** for large-scale performance. Do **not** claim million-record performance until actual benchmarks are executed and recorded against a seeded staging PostgreSQL 18 instance.

---

## 1. Architectural Performance Targets

| Metric | Target | Enforcement |
|---|---|---|
| Standard OLTP API latency | `p95 < 200ms` (read) / `p95 < 350ms` (transactional write) | Measured under realistic concurrency on staging |
| Availability target | `99.9%` | Health probes, graceful shutdown, connection pooling |
| Web Core Web Vitals | `LCP < 2.5s`, `INP <= 200ms`, `CLS < 0.1` | Self-hosted fonts, route code-splitting, reserved skeleton heights |
| Pagination ceiling | `limit <= 100` enforced on every list endpoint | Zod v4 validation (`z.number().int().min(1).max(100)`) |
| N+1 query budget | `0` loops issuing queries per row | Code review + query counting in integration tests |

---

## 2. Phase 1 Scaling Conventions

- **UUIDv7 primary keys** (PostgreSQL 18 native) prevent B-tree random-insert page splits.
- **Explicit `select` projections** eliminate `SELECT *` and accidental payload bloat.
- **Server-side pagination only** — no endpoint returns unbounded lists.
- **Keyset/cursor pagination contract** defined in `@sanad/shared` (`CursorPaginationQuerySchema`, `CursorPaginatedResponse`) for Phase 2+ high-volume tables (`beneficiaries`, `distributions`, `audit_logs` at scale).
- **Zero speculative caching:** Redis/Valkey is deferred until `EXPLAIN (ANALYZE, BUFFERS)` and load profiles show repeatable read hotspots.
- **Connection pooling:** App pool size is explicitly bounded via `DB_POOL_MAX` (default `10`). Place PgBouncer (`pool_mode = transaction`) in front of PostgreSQL when horizontally scaling API replicas.

---

## 3. Planned Benchmark Protocol (Phase 2+)

Before releasing beneficiary search or distribution workflows to production, execute against an isolated staging environment matching target CPU/RAM/NVMe specs:

1. **Synthetic Dataset Tiers:** Seed realistic **non-PII** synthetic Arabic names/households at **100k**, **1M**, and **5M** individual rows using `COPY` in `scripts/bench/`.
2. **Database Plan Verification:** Run `EXPLAIN (ANALYZE, BUFFERS)` on:
   - Exact national/external ID lookup (expects `Index Scan`).
   - Normalized Arabic prefix & trigram (`pg_trgm`) search (expects `Bitmap Index Scan` / `Index Scan`, never full `Seq Scan`).
   - Deep keyset pagination page 1 vs page 10,000 (expects flat latency).
   - Concurrent voucher redemption on the same entitlement (expects 1 success, N-1 atomic conflicts, zero double-spend).
3. **Load Testing Tooling:** Use `k6` with [`scripts/bench/phase2-k6.js`](../scripts/bench/phase2-k6.js) (non-destructive Phase 2 pagination, Arabic search, and optional bounded duplicate scan) or mixed read/write scenarios (e.g., 70% search/lookup, 20% eligibility checks, 10% distribution writes) at sustained and spike virtual-user levels.
   ```bash
   k6 run -e BASE_URL=http://localhost:3000/api/v1 -e SANAD_EMAIL=admin@sanad.local -e SANAD_PASSWORD='<password>' -e VUS=10 -e DURATION=30s scripts/bench/phase2-k6.js
   ```
4. **Metrics Recorded:** `p50`, `p95`, `p99`, error rate, DB CPU, `shared_blks_hit` vs `shared_blks_read`, lock wait time, vacuum/bloat stats, and peak API RSS memory.
5. **Pass Criteria:** Meet latency targets with `< 0.1%` 5xx error rate and zero deadlocks/unbounded memory growth; record actual benchmark JSON and commit summary to `docs/benchmarks/`.
