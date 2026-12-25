# AGENTS.md — Persistent Engineering Instructions for SANAD

> Read this file before modifying any code, schema, dependency, or design token in SANAD.

---

## 1. Platform Identity & Architectural Invariants

1. **Single centralized organization** — NOT a multi-tenant SaaS product. Do not scatter `tenant_id` columns across tables.
2. **Modular monolith** — Keep `apps/api` as one NestJS 12 (ESM) application with strict module boundaries (`apps/api/src/modules/<domain>`). Do **not** introduce microservices, Kafka, or Redis speculatively.
3. **Strict phase scope** — Do not implement future-phase business modules (beneficiaries, distribution, inventory, procurement, finance, etc.) without explicit user approval for that phase.
4. **Dependency boundaries:**
   - `packages/shared` must stay framework-agnostic (pure TS + Zod v4 only).
   - `apps/web` and `apps/mobile` communicate with `apps/api` exclusively via versioned REST endpoints (`/api/v1/*`, OpenAPI 3.1).

## 2. Verified Technology Pins (See `docs/DECISIONS.md`)

- **Node.js ESM (`"type": "module"`)** across `packages/shared` and `apps/api` (`module: "NodeNext"`, `.js` extensions on relative TS imports).
- **TypeScript `5.9.3`** (do not bump to TS 7.x until `typescript-eslint` and full Nest/Prisma tooling support it).
- **Prisma `7.10.1` + `@prisma/client@7.10.1` + `@prisma/adapter-pg@7.10.1`** (keep exact matched versions; do not drift CLI to v8 against v7 client).
- **NestJS `12.7.6`**, **Zod `4.6.7`** (use `ZodValidationPipe` + `z.strictObject()` + `z.flattenError()`, not `nestjs-zod`).
- **React `19.3.1` + Vite `8.4.6` + Tailwind CSS `4.3.5`**.
- **PostgreSQL `18`** (built-in `uuidv7()` primary keys).
- **Vitest `5.1.2`** across TS workspaces (`unplugin-swc` + `@swc/core` in `apps/api` for decorator metadata).
- **Flutter `3.47.8+` / Dart `3.13.7+`** in `apps/mobile`.

## 3. Database & Performance Rules

- Use `uuidv7()` UUID primary keys, `snake_case` plural table names, `snake_case` columns, and `TIMESTAMPTZ` (UTC).
- Use `NUMERIC`/exact decimals for money/quantities — never floats.
- Soft-delete (`deleted_at`) only where historically justified (`users`, future core registries). **Never** soft-delete append-only logs/ledgers (`audit_logs`, future stock/journal ledgers).
- **Never** load unbounded beneficiary datasets into application memory. Enforce server-side pagination (`limit <= 100`) and use keyset/cursor pagination for large tables.
- Always use explicit Prisma `select` projections (never return `passwordHash` or `refreshTokenHash`).
- Avoid N+1 queries; wrap multi-write state changes and paired audit entries in `prisma.$transaction`.
- **Arabic names:** Store raw legal names verbatim alongside normalized search keys (`normalizeArabicName`). **Never** auto-merge individuals based solely on similar names.
- Never claim million-record performance without real benchmark artifacts.
- Never edit an already-applied migration SQL file. Always create a new migration.

## 4. Security Rules

- **Deny-by-default:** `JwtAuthGuard`, `PermissionsGuard`, and `AccountTypeGuard` are global. Opt out with `@Public()` only where strictly required (health probes, login, refresh, logout).
- **Merchant isolation (hard invariant):** Accounts with `account_type = 'MERCHANT'` and the `merchant` role must **never** hold unrestricted beneficiary registry, user management, role management, or audit-log permissions. Keep this invariant covered by automated tests.
- **Passwords & Tokens:** Hash passwords with **Argon2id**. Keep web access JWTs **in-memory only**. Store refresh tokens as **SHA-256 hashes** in `user_sessions` and deliver via `HttpOnly` cookie with rotation + token-family reuse detection.
- **Secrets:** Never hardcode passwords, API keys, JWT secrets, or connection strings. Never log tokens, cookies, or passwords.
- **Validation & Errors:** Validate all external input with `z.strictObject()`. Return RFC 9457 `ProblemDetails` without stack traces. Parameterized queries only (never `$queryRawUnsafe`).
- **Audit:** Log all auth and admin mutations to `audit_logs` with sanitized metadata.

## 5. Design System & UX Rules

- **Arabic-first RTL (`lang="ar" dir="rtl"`):** Use CSS logical properties (`ps-*`, `pe-*`, `ms-*`, `me-*`, `start-*`, `end-*`, `text-start`). Isolate emails/IDs/codes/URLs with `dir="ltr"`.
- **Visual identity:** Editorial Civic / Swiss Humanitarian Ledger — warm stone canvas, hairline borders, Deep Humanitarian Teal primary (`--color-primary`), self-hosted `IBM Plex Sans Arabic`, `tabular-nums` for figures/dates.
- **Avoid:** Purple/neon gradients, excessive glassmorphism, decorative fake charts, overcrowded screens, fake buttons/dead links.
- **Accessibility:** WCAG AA contrast (`>= 4.5:1` normal / `>= 3:1` large & controls), visible `:focus-visible` rings, semantic HTML (`<button>`, `<a>`, `<label>`), `prefers-reduced-motion`, animate only `transform`/`opacity` (never `transition: all`).
- Reuse primitives from `apps/web/src/components/ui/` before creating custom one-off controls.

## 6. Testing & Verification Rules

- Write meaningful tests covering invariants, auth/authz denials (`401`/`403`), merchant isolation, validation rejection (`400`), error handling, and component accessibility.
- **Never** disable tests, weaken validation, use `--legacy-peer-deps` to hide incompatibilities, or suppress lint/type errors just to get a green build.
- Run `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run test`, `npm run build`, and (for mobile changes) `flutter analyze && flutter test` before reporting completion.
- Report unrun checks or unavailable services honestly; never claim something passed if it was not executed.
