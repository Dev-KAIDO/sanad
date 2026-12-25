# SANAD — Delivery Roadmap & Phases

---

## Phase 1: Engineering Foundation *(Current — Do Not Proceed to Phase 2 Without Approval)*

**Goal:** Establish a clean, secure, testable, RTL-first foundation ready for long-term humanitarian scale without architectural rework.

- [x] Architecture, DB, Security, Design System, ADR, and Agent documentation
- [x] npm workspaces monorepo (`apps/api`, `apps/web`, `apps/mobile`, `packages/shared`, `infrastructure`, `docs`, `scripts`)
- [x] PostgreSQL 18 + Prisma 7 schema (`organization_settings`, `users`, `roles`, `permissions`, `role_permissions`, `user_roles`, `user_sessions`, `audit_logs`) & initial migration SQL authored and validated (`prisma validate` passed; live `migrate deploy` + `seed` awaiting DB credentials/Docker daemon)
- [x] NestJS 12 ESM modular monolith API with strict Zod v4 validation, RFC 9457 errors, Pino structured logging, OpenAPI 3.1, health probes, and graceful shutdown
- [x] Argon2id auth, short-lived JWT access tokens, rotating HttpOnly refresh cookies with reuse detection, lockout/rate limiting
- [x] Granular RBAC, custom roles, merchant account-type isolation invariants, append-only audit logs
- [x] Reusable Arabic RTL design system (OKLCH Tailwind v4 tokens, `IBM Plex Sans Arabic`, accessible UI primitives) + working foundation screens (Login, Overview, Users, Roles, Audit Logs, Design System Gallery)
- [x] Flutter 3.47+ RTL mobile foundation mirroring SANAD design tokens and API client boundary
- [x] Docker Compose & Dockerfiles, quality scripts, unit/widget/component/API tests

---

## Phase 2: Beneficiaries, Families & Duplicate Review *(Planned — Pending Approval)*

- Individual & household/family registration with immutable legal names + normalized Arabic search keys
- Family relationship graph (head-of-household, spouse, dependents, effective dating, cycle prevention)
- PostgreSQL `pg_trgm` GIN indexes + keyset pagination tuned for multi-million-row growth
- Human-in-the-loop duplicate-detection review queue (**never auto-merge**)
- Field registration mobile workflow + baseline performance benchmark on synthetic 1M-row staging dataset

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
