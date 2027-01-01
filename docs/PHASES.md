# SANAD — Delivery Roadmap & Phases

---

## Phase 1: Engineering Foundation *(Completed & Merged into `main`)*

**Goal:** Establish a clean, secure, testable, RTL-first foundation ready for long-term humanitarian scale without architectural rework.

- [x] Architecture, DB, Security, Design System, ADR, and Agent documentation
- [x] npm workspaces monorepo (`apps/api`, `apps/web`, `apps/mobile`, `packages/shared`, `infrastructure`, `docs`, `scripts`)
- [x] PostgreSQL 18 + Prisma 7 schema (`organization_settings`, `users`, `roles`, `permissions`, `role_permissions`, `user_roles`, `user_sessions`, `audit_logs`) & verified migrations (`20261225000000_init_foundation`, `20261225010000_phase1_gate_hardening`)
- [x] NestJS 12 ESM modular monolith API with strict Zod v4 validation, RFC 9457 errors, Pino structured logging, OpenAPI 3.1, health probes, and graceful shutdown
- [x] Argon2id auth, short-lived JWT access tokens, rotating HttpOnly refresh cookies with reuse detection, CSRF origin/header guard, atomic lockout/rate limiting, `session_version` revocation
- [x] Granular RBAC, custom roles, merchant account-type isolation invariants, append-only DB-trigger-protected audit logs (`sanad_runtime` least-privilege verified)
- [x] Reusable Arabic RTL design system (OKLCH Tailwind v4 tokens, `IBM Plex Sans Arabic`, accessible UI primitives) + working foundation screens (Login, Overview, Users, Roles, Audit Logs, Design System Gallery)
- [x] Flutter 3.47.8 RTL mobile foundation mirroring SANAD design tokens and API client boundary
- [x] Docker Compose & Dockerfiles, GitHub Actions CI (3/3 jobs green), quality scripts, unit/widget/component/API integration tests

---

## Phase 2: Beneficiaries, Families & Duplicate Review *(Implemented on `feat/phase2-beneficiaries-families` — Pending PR Review)*

- [x] Individual beneficiary registration with immutable verbatim Arabic names + normalized search keys (`normalizeArabicName`, `normalizeArabicFuzzyKey`), identity/contact normalization, optimistic concurrency (`version`), and history-preserving soft archive
- [x] Family records, household representatives (`head_beneficiary_id`), history-preserving `family_memberships` (`is_current`, `joined_at`, `left_at`, `leave_reason`), explicit relationship types, DB partial unique invariants (single active family per beneficiary, single active `HEAD` per family), atomic transfers
- [x] PostgreSQL `pg_trgm` GIN indexes on both `beneficiaries` (`idx_beneficiaries_name_norm_trgm`, `idx_beneficiaries_name_fuzzy_trgm`) and `families` (`idx_families_name_norm_trgm`) + keyset cursor pagination + least-privilege sequence grants (`beneficiary_file_number_seq`, `family_code_seq`)
- [x] Explainable human-in-the-loop duplicate candidate detection & review queue: bounded prioritized prefilter (exact ID > exact phone > combined DOB+name > trigram similarity > recency tie-break), atomic `ON CONFLICT` scan upserts, conditional concurrency-safe review updates (`CONFIRMED_DUPLICATE`, `DISMISSED`, `DEFERRED` with mandatory note for confirm/dismiss and full audit trail; **never auto-merge / auto-delete / auto-reject**)
- [x] Arabic RTL web pages: Beneficiaries list/detail, Families list/detail & membership management, Duplicate review queue & side-by-side comparison dialog, updated Overview & navigation
- [ ] *Deferred beyond Phase 2 PR scope:* Field registration mobile workflow & synthetic 1M-row beneficiary benchmark on staging dataset (including composite/frequency tuning for common placeholder DOBs such as `1990-01-01` in the duplicate prefilter). *Operational requirement:* PostgreSQL databases must use a UTF-8 libc `LC_CTYPE` (e.g., `en_US.utf8` on Linux/Docker, `English_United States.utf8` on Windows) because `pg_trgm` ignores Arabic characters when `LC_CTYPE = C` (even with ICU `ar` or builtin `C.UTF-8`).

## Phase 3: Aid Programs, Eligibility & Entitlements *(Planned)*

- Humanitarian program definitions, funding caps, versioned eligibility rules
- Reproducible entitlement calculation & batch issuance jobs (idempotent)
- Household/individual appeal & override workflows with strict audit trail

## Phase 4: Merchants, Distribution & Offline Sync *(Planned)*

- Approved merchants, branches, contracts, strictly scoped merchant operator portal/mobile app
- Voucher/entitlement issuance & atomic redemption (`SELECT ... FOR UPDATE`, `Idempotency-Key`)
- Offline-first Flutter queue (`SQLite`/Drift encrypted local cache, conflict detection, delta pull)

## Phase 5: Inventory, Procurement & Financial Tracking *(Planned)*

- Warehouses, SKUs, lot/expiry tracking, double-entry immutable stock movement ledger
- Purchase requests, POs, goods receipt notes (GRN), supplier invoices
- Program budgets, disbursements, merchant settlements, append-only financial journal (`NUMERIC`)

## Phase 6: Reporting, Exports & Operational Hardening *(Planned)*

- Materialized views / read-replica reporting pipeline, scheduled async CSV/PDF exports (Arabic RTL)
- Load/soak testing, observability stack (Prometheus/OpenTelemetry/alerting), backup restore drills
- Security assessment & production deployment hardening
