# SANAD — System Architecture

> **Platform:** SANAD (سند) — Unified Humanitarian Management Platform
> **Phase:** Phase 1 — Engineering Foundation
> **Architecture Style:** Modular Monolith (Single Centralized Organization)
> **Status:** Foundation Baseline (2026-12-25)

---

## 1. Architectural Vision & Scope

SANAD is a **single-organization centralized humanitarian management platform**, designed for long-term operational reliability and eventual growth to millions of beneficiary records. It is **not** a multi-tenant SaaS product for unrelated organizations.

We intentionally adopt a **modular monolith** architecture rather than microservices:
- Simplifies transactional consistency across beneficiary eligibility, entitlements, inventory, and distribution records.
- Avoids premature distributed-systems overhead (network partitions, distributed transactions, service mesh, duplicated schemas).
- Preserves strict **internal module boundaries** so individual domains can evolve independently and, only if measured bottlenecks ever justify it, be extracted cleanly later.

---

## 2. Monorepo Structure

```text
sanad/
├── apps/
│   ├── api/                 # NestJS 12 (ESM) + Prisma 7 + PostgreSQL 18 REST API
│   ├── web/                 # React 19 + Vite 8 + Tailwind CSS v4 (Arabic RTL Admin)
│   └── mobile/              # Flutter 3.47+ / Dart 3.13+ (Field & Merchant App Foundation)
├── packages/
│   └── shared/              # Framework-agnostic TS contracts, RBAC keys, Zod v4 schemas, Arabic text utils
├── infrastructure/
│   ├── docker/              # Dockerfiles (API, Web) & PostgreSQL initialization assets
│   └── docker-compose.yml   # Local PostgreSQL 18 + containerized service profiles
├── docs/                    # Architecture, DB, Security, Design System, ADRs, Guides
├── scripts/                 # Cross-platform environment, DB, and verification helpers
├── AGENTS.md                # Persistent engineering rules for future AI/human contributors
├── README.md                # Quick-start and repository overview
└── package.json             # npm workspaces root configuration
```

### Dependency Direction Rules

```mermaid
flowchart TD
    Web["apps/web (React 19)"] --> Shared["packages/shared (Pure TS + Zod v4)"]
    Api["apps/api (NestJS 12 ESM)"] --> Shared
    Api --> DB[("PostgreSQL 18")]
    Mobile["apps/mobile (Flutter)"] -. "REST /api/v1 (OpenAPI 3.1)" .-> Api
    Web -. "REST /api/v1 (OpenAPI 3.1)" .-> Api
```

- `packages/shared` **must never** import from `apps/api`, `apps/web`, NestJS, Prisma, React, or Node-only APIs.
- `apps/web` **must never** import from `apps/api` or Prisma directly; all communication happens via versioned REST API contracts (`/api/v1/*`).
- `apps/mobile` consumes the exact same versioned REST contracts (OpenAPI 3.1 spec served at `/api/docs-json`).

---

## 3. Backend Modular Monolith Architecture (`apps/api`)

### 3.1 Layering Inside Each Module

Every domain module follows a clean vertical slice:

```text
modules/<domain>/
├── <domain>.module.ts
├── <domain>.controller.ts     # HTTP boundary, route guards, Zod validation, Swagger metadata
├── <domain>.service.ts        # Business rules, transactions, RBAC invariants, audit emission
├── <domain>.schemas.ts        # Zod v4 request/query validation schemas (strict objects)
├── <domain>.repository.ts     # Optional: isolate complex SQL / keyset queries from service logic
└── __tests__/                 # Unit & integration tests
```

### 3.2 Implemented Phase 1 Modules (Core Foundation)

| Module | Responsibility |
|---|---|
| `config` | Strict Zod v4 environment validation at startup (fail-closed if secrets/DB URL missing). |
| `database` | Prisma 7 client with `@prisma/adapter-pg` driver adapter, connection pool config, lifecycle hooks, graceful shutdown, and transaction helper conventions. |
| `health` | Liveness (`/api/v1/health/live`) and readiness (`/api/v1/health/ready` probing PostgreSQL) endpoints plus system metadata (`/api/v1/health`). |
| `audit` | Append-only audit logging service with secret/PII redaction and paginated query API (`audit_logs:read`). |
| `auth` | Login (Argon2id verification), lockout tracking, short-lived JWT access tokens, rotating HttpOnly refresh cookies with reuse detection, logout, and `/me`. |
| `users` | Staff & merchant account management, server-side pagination, search, role assignment, status toggle, and strict merchant account isolation rules. |
| `roles` | Custom role definitions, granular permission catalog sync, role-permission updates, and invariant checks preventing unrestricted beneficiary access on merchant roles. |
| `organization` | Single centralized organization configuration profile (read/update). |

### 3.3 Planned Future Module Boundaries (NOT Implemented in Phase 1)

| Module Boundary | Planned Responsibility | Key Integrity / Scaling Rule |
|---|---|---|
| `beneficiaries` | Individual & family registration, national/external IDs, normalized Arabic search keys, verification statuses. | Never load full datasets into memory; keyset pagination + trigram/B-tree search; no auto-merge. |
| `family-relationships` | Household links, head-of-household, spouse/dependent graphs, custody/status history. | Prevent circular graphs; effective-dated relationships for historical entitlement audits. |
| `aid-programs` | Humanitarian programs, eligibility criteria rules, entitlement cycles, budget ceilings. | Versioned eligibility rules; reproducible calculation records. |
| `distribution` | Entitlement issuance, vouchers/baskets, redemption workflows, duplicate-redemption guards. | Mandatory idempotency keys + database unique/row-level locks (`SELECT ... FOR UPDATE`). |
| `merchants` | Approved merchants & suppliers, branches, contracts, settlement profiles, scoped operator accounts. | Strict isolation: merchants only see assigned redemption vouchers/tokens, never full beneficiary registries. |
| `inventory` | Warehouses, SKUs, batches/expiry dates, stock movements (double-entry ledger style). | Never mutate stock totals directly without an immutable movement entry in the same transaction. |
| `procurement` | Purchase requests, RFQs, purchase orders, goods receipt notes (GRN), supplier invoices. | Approval state machine + reconciliation with inventory receipts. |
| `finance` | Program budgets, allocations, disbursements, merchant settlements, ledger entries. | Immutable append-only journal entries; exact integer/decimal arithmetic (`NUMERIC`), never floats. |
| `reporting` | Operational KPIs, donor/audit exports, scheduled aggregate materialized views. | Read replicas / materialized views / background export jobs — never heavy live full-table scans on OLTP paths. |
| `offline-sync` | Field/merchant offline queue ingestion, conflict detection, delta pull cursors. | Device-scoped sync tokens, idempotent mutation IDs, explicit human resolution for conflicting beneficiary edits. |

*(Note: Audit logs (`audit`) and Identity & Access Management (`auth`, `users`, `roles`) are implemented in Phase 1; the 10 domain boundaries above are intentionally deferred to Phase 2+.)*

---

## 4. API Design Conventions

- **Base Path & Versioning:** URI versioning via `/api/v1/...`. Breaking changes require `/api/v2/...` with a documented deprecation window.
- **Documentation:** OpenAPI 3.1 contract generated via `@nestjs/swagger` (interactive UI at `/api/docs` in non-production environments; JSON contract at `/api/docs-json`).
- **Error Format:** RFC 9457 `ProblemDetails` (`type`, `title`, `status`, `detail`, `instance`, `requestId`, optional `errors` field map). Stack traces are never returned to clients.
- **Correlation:** Every request receives or propagates `x-request-id` (validated safe length/chars), included in Pino structured logs, error responses, and audit log entries.
- **Validation:** Strict Zod v4 schemas (`z.strictObject()`) via `ZodValidationPipe` rejecting unknown fields with HTTP `400`.
- **Pagination:** Server-side only; `limit` capped at `100` (default `20`). Phase 1 admin lists support bounded offset pagination for small tables and define cursor/keyset pagination contracts (`cursor`, `limit`, `nextCursor`, `hasMore`) required for large tables (beneficiaries, distributions, audit logs at scale).

---

## 5. Cross-Cutting Concerns

- **Logging:** Structured JSON logs via `nestjs-pino` / `pino` with redaction of `authorization`, `cookie`, `password`, `token`, `refreshToken`, and `secret` keys.
- **Resilience:** Explicit DB/HTTP timeouts, graceful `SIGTERM`/`SIGINT` shutdown draining active HTTP connections before closing PostgreSQL pools.
- **Caching:** **Not added speculatively in Phase 1.** Introduce Redis/Valkey only when profiling or load tests prove a concrete bottleneck (see `docs/PERFORMANCE_TESTING.md`).
- **Background Jobs:** **Not added speculatively in Phase 1.** When exports, notifications, or duplicate-detection batch scans arrive in Phase 2+, introduce a transactional outbox / PostgreSQL-backed or queue worker with idempotency and dead-letter handling.
