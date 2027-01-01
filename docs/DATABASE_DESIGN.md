# SANAD — Database Design & Conventions

> **Database Engine:** PostgreSQL 18 (verified locally: `18.3`)
> **ORM:** Prisma ORM `7.10.1` (`prisma-client` generator + `@prisma/adapter-pg`)
> **Strategy:** Single centralized relational schema built for integrity and large-scale indexed access.

---

## 1. Naming Conventions

| Object | Convention | Example |
|---|---|---|
| Tables | `snake_case`, plural | `users`, `role_permissions`, `audit_logs` |
| Columns | `snake_case`, singular | `full_name`, `created_at`, `deleted_at` |
| Prisma models | `PascalCase`, singular, mapped via `@@map` | `model User { ... @@map("users") }` |
| Prisma fields | `camelCase`, mapped via `@map` | `fullName String @map("full_name")` |
| Foreign key columns | `<referenced_entity>_id` | `user_id`, `role_id`, `actor_user_id` |
| Booleans | `is_` / `has_` / `must_` prefix | `is_active`, `is_system`, `must_change_password` |
| Timestamps | `_at` suffix, always `TIMESTAMPTZ` (UTC) | `created_at`, `updated_at`, `revoked_at` |
| Enums | `UPPER_SNAKE_CASE` values, `snake_case` PG type | `account_type` (`STAFF`, `MERCHANT`, `SYSTEM`) |
| Indexes | `idx_<table>_<columns>` / `uq_<table>_<columns>` | `idx_audit_logs_created_at` |

---

## 2. Primary Key Strategy

- **Primary Keys:** PostgreSQL 18 built-in **`uuidv7()`** (`@db.Uuid @default(dbgenerated("uuidv7()"))`).
- **Why UUIDv7 over UUIDv4 or `BIGSERIAL`:**
  - Time-ordered prefix preserves **B-tree index locality** and minimizes page fragmentation when tables grow to millions of rows (unlike random UUIDv4).
  - Globally unique and safe for offline-first mobile generation and idempotent sync without colliding with centralized sequences (unlike `BIGSERIAL`).
  - Does not leak sequential record counts in external URLs/APIs.
- **Note on PG < 18 compatibility:** SANAD targets PostgreSQL 18+. If an older PG 16–17 environment is ever required, install `pg_uuidv7` or generate UUIDv7 in the application layer.

---

## 3. Foreign Keys, Timestamps & Integrity Rules

- **Explicit Foreign Keys:** Every relationship enforces database-level FK constraints with deliberate `ON DELETE` policies:
  - Owned ephemeral/join records (`role_permissions`, `user_roles`, `user_sessions`): `ON DELETE CASCADE`.
  - Historical/audit references (`audit_logs.actor_user_id`, `user_roles.assigned_by_id`): `ON DELETE SET NULL` (never lose audit history!).
  - Future domain financial/distribution records: `ON DELETE RESTRICT` (never cascade-delete financial or aid ledgers).
- **Timestamps:** All tables include `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`. Mutable entities also include `updated_at TIMESTAMPTZ NOT NULL` maintained by Prisma `@updatedAt` (and explicit triggers where raw SQL updates occur). Append-only tables (`audit_logs`) intentionally omit `updated_at` and `deleted_at`.
- **Financial & Quantity Types:** Always use `NUMERIC(p, s)` (Prisma `Decimal`) or exact minor-unit integers — never floating-point `FLOAT`/`DOUBLE PRECISION`.
- **Check Constraints:** Enforce invariants at the database layer via migration SQL where Prisma PSL cannot express them (e.g., singleton check on `organization_settings`, non-negative counters, valid ranges).

---

## 4. Soft Deletion Policy

Soft deletion (`deleted_at TIMESTAMPTZ NULL`) is applied **selectively**, never blindly across every table:
- **Use soft delete (`deleted_at`):** Core identity/operational entities that may be referenced by historical audits, entitlements, or distributions (`users`, and future `beneficiaries`, `families`, `merchants`, `warehouses`).
  - Pair with **partial unique indexes** where needed so a soft-deleted identifier does not permanently block valid re-registration unless business policy forbids it (note: for `users.email`, we keep email unique across accounts in Phase 1 to prevent identity confusion/impersonation of deactivated staff; review carefully per domain in Phase 2).
- **Do NOT soft delete:**
  - Append-only logs & ledgers (`audit_logs`, future stock movements, journal entries) — immutable by design.
  - Join tables (`role_permissions`, `user_roles`) — state transitions are recorded in `audit_logs`.
  - Ephemeral session rows (`user_sessions`) — tracked explicitly via `revoked_at` and `expires_at` and pruned via scheduled retention jobs later.

---

## 5. Phase 1 Schema Overview

```mermaid
erDiagram
    organization_settings {
        int singleton_key PK
        varchar name_ar
        varchar name_en
        varchar default_locale
        varchar timezone
        timestamptz created_at
        timestamptz updated_at
    }
    users {
        uuid id PK
        varchar email UK
        varchar password_hash
        varchar full_name
        enum account_type
        boolean is_active
        boolean must_change_password
        int failed_login_count
        timestamptz locked_until
        timestamptz last_login_at
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }
    roles {
        uuid id PK
        varchar code UK
        varchar name_ar
        varchar name_en
        boolean is_system
        timestamptz created_at
        timestamptz updated_at
    }
    permissions {
        uuid id PK
        varchar code UK
        varchar module
        varchar name_ar
        varchar name_en
        boolean is_reserved
        timestamptz created_at
    }
    role_permissions {
        uuid role_id PK,FK
        uuid permission_id PK,FK
        timestamptz created_at
    }
    user_roles {
        uuid user_id PK,FK
        uuid role_id PK,FK
        uuid assigned_by_id FK
        timestamptz assigned_at
    }
    user_sessions {
        uuid id PK
        uuid user_id FK
        uuid token_family_id
        varchar refresh_token_hash UK
        timestamptz expires_at
        timestamptz revoked_at
        varchar revoked_reason
        uuid replaced_by_session_id FK
        varchar ip_address
        varchar user_agent
        timestamptz created_at
    }
    audit_logs {
        uuid id PK
        uuid actor_user_id FK
        varchar action
        varchar entity_type
        varchar entity_id
        varchar request_id
        varchar ip_address
        varchar user_agent
        jsonb metadata
        timestamptz created_at
    }

    users ||--o{ user_roles : has
    roles ||--o{ user_roles : assigned_to
    roles ||--o{ role_permissions : grants
    permissions ||--o{ role_permissions : included_in
    users ||--o{ user_sessions : owns
    users ||--o{ audit_logs : performs
```

---

## 6. Migration Workflow

1. Modify `apps/api/prisma/schema.prisma` (single source of truth).
2. Generate SQL migration in development:
   ```bash
   npm --workspace @sanad/api exec prisma migrate dev --name <descriptive_snake_case_name>
   ```
3. Review the generated SQL under `apps/api/prisma/migrations/` for:
   - Dangerous table locks or destructive drops.
   - Missing indexes on foreign keys and filter/sort columns.
   - DB-level `CHECK` constraints or partial/trigram indexes added manually where PSL lacks syntax.
4. For production zero-downtime migrations:
   - Set `lock_timeout = '3s'` and `statement_timeout = '30s'`.
   - Use **expand-and-contract** (add nullable column → backfill in batches → add constraint/NOT NULL → drop legacy column in a subsequent release).
   - Use `CREATE INDEX CONCURRENTLY` outside transaction blocks on large populated tables.
5. Apply committed migrations in CI/CD / production:
   ```bash
   npm --workspace @sanad/api exec prisma migrate deploy
   ```
6. Regenerate Prisma client after every schema change:
   ```bash
   npm --workspace @sanad/api exec prisma generate
   ```

---

## 7. Indexing & Large-Scale Query Guidelines

- **Index every FK column** used in joins or cascading checks (PostgreSQL does not auto-index FK columns).
- **Composite indexes follow Equality → Range/Sort (`ESR`) rule:** e.g., `(actor_user_id, created_at DESC)` and `(entity_type, entity_id, created_at DESC)`.
- **No `SELECT *` on hot paths:** Use explicit Prisma `select` projections to minimize payload size and I/O, especially when excluding sensitive columns (`passwordHash`, `refreshTokenHash`).
- **Avoid N+1 queries:** Fetch related records via batched `include` / `in:` lookups or SQL joins — never query inside a loop.
- **No unbounded queries:** Never load an entire beneficiary dataset into application memory. Enforce capped `limit` (`<= 100`) and use **keyset (cursor) pagination** on `(created_at DESC, id DESC)` for large tables.
- **Phase 1 Endpoint Strategy:**
  - `GET /api/v1/audit-logs/cursor` (used by `AuditLogsPage.tsx`) — keyset cursor on `idx_audit_logs_created_id_desc` with zero `COUNT(*)`; `action` filter uses lowercase prefix matching accelerated by `varchar_pattern_ops`.
  - `GET /api/v1/users/cursor` — keyset cursor on `idx_users_created_id_desc` for large staff/merchant directories. *(Note: the optional `search` filter currently uses case-insensitive substring `contains` (`ILIKE '%...%'`), which does not use a standard B-tree index; cursor pagination improves deep page traversal, not substring scans. If `users` ever grows very large, add `pg_trgm` GIN indexes or normalized prefix keys before relying on substring search at scale.)*
  - `GET /api/v1/audit-logs` and `GET /api/v1/users` — retained bounded offset pagination (`limit <= 100`) for small admin views requiring total page counts.
- **Verify with `EXPLAIN (ANALYZE, BUFFERS)`** on seeded representative datasets before claiming query performance.

---

## 8. Transaction Handling Conventions

- Use `prisma.$transaction(async (tx) => { ... }, { maxWait: 5000, timeout: 10000 })` for multi-write state changes so partial failures roll back atomically.
- Audit log entries tied to a mutation should be written **inside the same transaction** (`tx.auditLog.create(...)`) whenever atomicity matters (e.g., role permission changes, user creation/deactivation).
- Never execute outbound network calls (email, SMS, payment webhooks) inside a database transaction — use the Transactional Outbox pattern when introduced in later phases.
- For future stock/entitlement decrements under concurrency, lock rows predictably (`SELECT ... FOR UPDATE` in deterministic ID order) or use conditional atomic updates (`UPDATE ... WHERE balance >= $amount RETURNING ...`).

---

## 9. Arabic Name Normalization & Future Duplicate Detection (Phase 2 Blueprint)

Phase 1 provides a pure, deterministic helper (`normalizeArabicName`) in `@sanad/shared` and documents the design contract for Phase 2 beneficiary registration:

### Normalization Rules (Non-Destructive)
Store the **original legal name verbatim** (`first_name`, `father_name`, `grandfather_name`, `family_name`, `full_name_raw`) alongside a **computed search/comparison key** (`full_name_normalized`):
1. Unicode NFKC normalization and trim/collapse repeated whitespace.
2. Remove Arabic diacritics (`tashkeel`: U+064B–U+065F, U+0670) and tatweel (`ـ`, U+0640).
3. Unify Alef variants (`أ إ آ ٱ` → `ا`).
4. Unify Teh Marbuta (`ة` → `ه`) **only in the normalized search key**, never modifying display text.
5. Unify Alef Maqsura (`ى` → `ي`).
6. Unify Hamza-on-Waw/Ya variants where appropriate for fuzzy matching (`ؤ` → `و`, `ئ` → `ي`) in a secondary phonetic/fuzzy key while preserving the canonical normalized key.
7. Normalize Arabic-Indic digits (`٠-٩` → `0-9`) for national IDs, phone numbers, and codes.

### Supported Locale & Arabic `pg_trgm` Verification Requirement
PostgreSQL's `pg_trgm` extension classifies word characters using the database's libc **`LC_CTYPE`**. On PostgreSQL 18:
- **Supported (Linux / Docker):** `en_US.utf8` (verified via CI Behavioral Probe).
- **Supported (Windows):** `English_United States.utf8` (verified locally: `show_trgm` returns `23` trigrams and `similarity('عبدالرحمن محمود الزعبي', 'عبد الرحمن محمود الزعبي') = 0.875`).
- **Unsupported:** `LC_CTYPE = C` — **even when combined with `LOCALE_PROVIDER = icu` (`ar`) or `builtin` (`C.UTF-8`)** — causes `pg_trgm` to return `0` Arabic trigrams and `similarity = 0`.

The API validates **actual runtime `pg_trgm` Arabic behavior** (never trusting locale strings alone) on startup (`PrismaService.onModuleInit`) and in `GET /api/v1/health/ready` (returns HTTP `503` with an actionable diagnostic if unsupported, without altering or recreating any existing database).

### Duplicate Detection Policy (Strict Human-in-the-Loop)
- Use PostgreSQL `pg_trgm` GIN indexes on `full_name_normalized` combined with exact/fuzzy checks on national ID, date of birth, phone, and household links to surface **potential duplicate candidates** scored by confidence.
- **CRITICAL INVARIANT: SANAD must NEVER automatically merge individuals based solely on similar names.** Shared Arabic family and compound names are extremely common.
- Potential matches enter a **manual review queue** where authorized staff compare source documents and explicitly record a decision (`CONFIRMED_DISTINCT`, `CONFIRMED_DUPLICATE_MERGED`, `ESCALATED`) with full audit history.
