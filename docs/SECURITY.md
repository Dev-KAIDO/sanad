# SANAD — Security Architecture & Controls

> **Baseline Standard:** OWASP Top 10:2025 & OWASP API Security Top 10 (2023)
> **Principle:** Deny-by-default, least privilege, fail-closed, auditable.

---

## 1. Threat Context

SANAD handles sensitive humanitarian data: vulnerable individuals, family relationships, vulnerability/eligibility assessments, aid entitlements, inventory movements, and financial settlements. Primary threat actors and risks include:
- Unauthorized access to beneficiary registries (especially cross-role escalation by merchants or external actors).
- Credential stuffing, brute-force attacks, and stolen refresh tokens.
- Tampering with distribution records, duplicate aid redemption, or unaudited administrative overrides.
- Exposure of PII/secrets via logs, error messages, misconfigured CORS, or hardcoded credentials.

---

## 2. Authentication Architecture

| Control | Phase 1 Implementation |
|---|---|
| Password hashing | **Argon2id** (`argon2` npm package; memory cost 64 MiB, time cost 3, parallelism 1 — configurable via validated constants, never MD5/SHA/plaintext). |
| Access tokens | Short-lived signed **JWT** (`HS256` with min 32-byte secret from env, default TTL `15m`), sent via `Authorization: Bearer <token>` header. Never stored in `localStorage` across tabs blindly — kept **in-memory** on the web client! |
| Refresh tokens | Opaque CSPRNG tokens (256-bit entropy), stored in **PostgreSQL `user_sessions` as SHA-256 hashes only** (never plaintext). Delivered via **`HttpOnly; SameSite=Strict/Lax; Path=/api/v1/auth` cookie** (`Secure` enforced in production). |
| Rotation & reuse detection | Every `/auth/refresh` rotates the session atomically within a transaction, linking `replaced_by_session_id`. Presenting a revoked/rotated token immediately **revokes the entire `token_family_id`** and logs an audit event (`auth.refresh_token_reuse_detected`). |
| Brute-force protection | Rate limiting via `@nestjs/throttler` (tighter limits on `/auth/login` and `/auth/refresh`) + per-account failed-login counter & temporary lockout (`MAX_FAILED_LOGINS = 5`, lockout `15m`). Generic failure message prevents email enumeration. |
| Constant-time UX | Unknown-email login attempts run a dummy Argon2id verification or normalized timing flow to reduce timing-based account enumeration. |
| CSRF protection | Cookie-authenticated endpoints (`POST /auth/refresh`, `POST /auth/logout`) are protected by **`CsrfOriginGuard`**: rejects `Sec-Fetch-Site: cross-site`, enforces strict `Origin` (or `Referer` origin fallback) matching `CORS_ORIGINS`, rejects `Origin: null` and requests missing both `Origin` & `Referer`, **and** requires custom non-simple header `x-sanad-csrf: 1` (not relying on CORS alone). Refresh cookie uses `HttpOnly; SameSite=Lax; Path=/api/v1/auth` (`Secure` mandatory in production). |
| Session revocation | `users.session_version` (embedded as `sv` claim in access JWT) plus `user_sessions.revoked_at`. Account deactivation, role changes, role permission edits, self password change (`POST /auth/change-password`), and admin password reset (`POST /users/:id/reset-password`) all atomically increment `session_version` **and** revoke all active refresh sessions so both existing access JWTs and refresh cookies fail immediately with `401`. |
| Concurrent login lockout | Atomic row-level parameterized SQL `UPDATE ... RETURNING` in `AuthService` eliminates read-modify-write lost updates under simultaneous failed login attempts. Successful login performs a conditional atomic update checking `is_active`, `deleted_at IS NULL`, and expired/null `locked_until`. |
| Mobile tokens (Phase 2+) | Flutter will store tokens exclusively in platform secure storage (Android Keystore / iOS Keychain) — never `SharedPreferences` plaintext. |

---

## 3. Authorization (RBAC + Granular Permissions + Account Isolation)

- **Deny-by-Default Global Guards:**
  1. `JwtAuthGuard` — registered globally (`APP_GUARD`); endpoints must explicitly opt out via `@Public()` (only health probes, login, refresh, logout).
  2. `PermissionsGuard` — checks granular `resource:action` permissions required by `@RequirePermissions(...)`.
  3. `AccountTypeGuard` — checks `@AllowedAccountTypes(...)` so staff/admin routes reject `MERCHANT` accounts even if misconfigured.
- **Merchant Isolation Invariant (Hard Rule):**
  - Merchant user accounts (`account_type = 'MERCHANT'`) **must never** receive unrestricted beneficiary registry permissions (`beneficiaries:*_all`, `beneficiaries:list`, `users:manage`, `roles:manage`, `audit_logs:read`, `organization:manage`).
  - This invariant is enforced **both** at runtime (in `RolesService` whenever assigning permissions or roles) **and** verified by automated tests.
  - In future phases, merchant API endpoints will additionally enforce object-level ownership (`BOLA`/`IDOR`) checks scoping every voucher/redemption/settlement query to the authenticated merchant's ID.
- **Built-in System Role Blueprints (Seeded for Phase 1 Foundation):**
  - `super_admin` — Full system administration (all non-reserved Phase 1 permissions; protected from accidental self-lockout/deletion).
  - `registration_staff` — Reserved for Phase 2 beneficiary registration (no admin/security permissions in Phase 1).
  - `distribution_staff` — Reserved for Phase 2 distribution operations (no admin/role permissions in Phase 1).
  - `warehouse_staff` — Reserved for Phase 2 inventory operations (no beneficiary PII permissions in Phase 1).
  - `merchant` — Strictly isolated `MERCHANT` account type with **zero** administrative or beneficiary registry permissions.
  - `auditor` — Read-only access to `audit_logs:read`, `organization:read`, `users:read`, `roles:read`.

---

## 4. Input Validation & OWASP Controls

- **Strict Boundary Validation (API3 / A05):** All request bodies, queries, and params pass through `ZodValidationPipe` using `z.strictObject()` (rejects unknown/mass-assignment fields with `400`).
- **Injection Prevention (A05):** Parameterized Prisma queries only. Any future raw SQL (`$queryRaw`) must strictly use tagged template literals (never string concatenation or `$queryRawUnsafe`).
- **Security Headers & CORS (A02):** `helmet` enabled (CSP tuned for API/Swagger, `X-Content-Type-Options`, `Referrer-Policy`, `Frame-Options`). CORS allowlist explicitly configured via `CORS_ORIGINS` (never `*` with `credentials: true`).
- **Request Limits (API4):** JSON body size capped (`1mb` default), pagination `limit` capped (`<= 100`), request timeouts bounded.
- **Error Handling (A10):** Global RFC 9457 exception filter maps errors cleanly, fails closed on unexpected exceptions (`500 Internal Server Error` generic message), and never exposes stack traces, SQL details, or secrets.

---

## 5. Audit Logging (A09)

Every security-sensitive and administrative operation writes an immutable record to `audit_logs`:
- Authentication: `auth.login_succeeded`, `auth.login_failed`, `auth.account_locked`, `auth.logout`, `auth.refresh_token_reuse_detected`.
- Identity & Access: `user.created`, `user.updated`, `user.status_changed`, `user.roles_updated`, `role.created`, `role.permissions_updated`.
- System: `organization.updated`.

Metadata is sanitized through an explicit denylist (`password`, `passwordHash`, `token`, `refreshToken`, `secret`, `authorization`, `cookie`, `apiKey`) before persistence.

### Audit Log Database-Level Immutability & Threat Model
- **Migration trigger layer (`20261225010000_phase1_gate_hardening`):** PL/pgSQL trigger `prevent_audit_log_mutation()` rejects `UPDATE`, `DELETE` (`FOR EACH ROW`), and `TRUNCATE` (`FOR EACH STATEMENT`) with SQLSTATE `42501`.
- **Least-privilege role layer (`infrastructure/docker/postgres/02-audit-least-privilege.sql`):** Revokes `UPDATE`, `DELETE`, and `TRUNCATE` on `audit_logs` from the non-owner runtime API role (`sanad_runtime`), granting only `SELECT` and `INSERT`.
- **Documented Limitation:** This is **not** cryptographically tamper-proof WORM storage against a compromised PostgreSQL superuser or table owner (who could drop triggers or alter grants). For regulated production deployments, run the API strictly as `sanad_runtime` (never table owner) and ship audit events continuously to an external immutable log sink.
- **Note on hard-deleting users:** Because the `UPDATE` trigger blocks `ON DELETE SET NULL` cascading onto `audit_logs.actor_user_id`, users referenced by audit logs must be soft-deleted (`deleted_at`) rather than hard-deleted.

---

## 6. Secret Management & Environment Rules

- **Zero hardcoded secrets:** Passwords, JWT signing secrets, DB credentials, and API keys are never committed to source control.
- `.env` files are git-ignored; only `.env.example` files with clear placeholders and generation instructions are committed.
- **Fail-closed startup validation:** `apps/api` validates `JWT_ACCESS_SECRET` length (`>= 32` chars), rejects known placeholder strings in production, and exits non-zero on invalid configuration.
- **Initial admin bootstrap:** The seed script reads `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD` from environment variables — it refuses to run with empty or weak defaults, and marks `must_change_password = true` in non-dev setups.
- **Production recommendation:** Store secrets in a dedicated secret manager (Vault, cloud KMS/Secret Manager) and enforce TLS (`sslmode=verify-full`) for PostgreSQL connections and HTTPS at the reverse proxy.
