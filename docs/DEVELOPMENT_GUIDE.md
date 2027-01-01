# SANAD — Development Guide

---

## 1. Prerequisites

| Tool | Verified Version | Purpose |
|---|---|---|
| Node.js | `v26.13.0` (minimum `>= 22.12`) | Monorepo runtime (`apps/api`, `apps/web`, `packages/shared`) |
| npm | `11.20.0` | Workspaces package manager |
| PostgreSQL | `18.3` (local service OR Docker Compose) | Primary database (`uuidv7()` built-in) |
| Docker Desktop | `29.10.1` / Compose `v5.8.1` (optional) | Containerized PostgreSQL / API / Web |
| Flutter / Dart | `3.47.8` / `3.13.7` | Mobile application (`apps/mobile`) |
| Git | `2.56.1` | Version control |

---

## 2. First-Time Setup

### Step 1: Install Workspace Dependencies
```bash
npm install
```

### Step 2: Configure Environment Files
Copy the example environment templates and supply your own strong local secrets (never commit `.env` files!):
```bash
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
```

Generate a cryptographically random `JWT_ACCESS_SECRET` (minimum 32 bytes):
```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

### Step 3: Start PostgreSQL 18 (UTF-8 Arabic `pg_trgm` Required)
Choose **one** option:
- **Option A — Docker Compose (recommended for clean parity):**
  ```bash
  docker compose -f infrastructure/docker-compose.yml up -d postgres
  ```
  > **PostgreSQL 18 Docker volume note:** The official `postgres:18` / `postgres:18-alpine` image stores `PGDATA` under `/var/lib/postgresql/18/docker` and mounts `/var/lib/postgresql` (not `/var/lib/postgresql/data`). Never mount a pre-PG18 data volume directly into PG18.
- **Option B — Existing Local PostgreSQL 18 Service (Windows / Linux):**
  Create a dedicated database & least-privilege dev user with a **UTF-8 libc `LC_CTYPE`** that classifies Arabic letters as alphanumeric:
  - **Linux / Docker:** `en_US.utf8` (`LC_COLLATE = 'en_US.utf8' LC_CTYPE = 'en_US.utf8'`)
  - **Windows:** `English_United States.utf8` (`CREATE DATABASE sanad_dev TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'English_United States.utf8' LC_CTYPE 'English_United States.utf8';`)
  - **Unsupported:** Plain `C` / `POSIX` `LC_CTYPE` — even with `LOCALE_PROVIDER = icu` or `builtin C.UTF-8` — causes `pg_trgm` to return `0` Arabic trigrams. Verify behavior via `GET /api/v1/health/ready` (`arabicSearch.status === "ok"`). SANAD never alters or recreates an existing database automatically.

### Step 4: Generate Prisma Client, Apply Migrations & Seed Foundation Data
```bash
npm --workspace @sanad/api exec prisma generate
npm --workspace @sanad/api exec prisma migrate deploy
npm --workspace @sanad/api run db:seed
```
> **Note:** `db:seed` requires `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD` in your environment (at least 12 characters). It seeds **only** organization settings, system roles, granular permissions, and the bootstrap admin account — zero fake beneficiary data.

### Step 5: Build Shared Package & Run Applications
```bash
npm run build --workspace @sanad/shared

# Terminal 1: API (http://localhost:3000/api/v1, Swagger at /api/docs)
npm run dev --workspace @sanad/api

# Terminal 2: Web Admin (http://localhost:5173)
npm run dev --workspace @sanad/web

# Terminal 3: Mobile App (Flutter)
cd apps/mobile && flutter pub get && flutter run
```

---

## 3. Daily Quality & Testing Commands

| Command | Action |
|---|---|
| `npm run check:env` | Checks required toolchain and `.env` presence (never prints secrets) |
| `npm run build` | Builds `packages/shared`, `apps/api`, and `apps/web` |
| `npm run typecheck` | Strict TypeScript type checking across all TS workspaces |
| `npm run lint` | ESLint 10 flat-config linting across all TS workspaces |
| `npm run format:check` | Prettier formatting verification |
| `npm run test` | Runs Vitest unit tests across `shared`, `api`, and `web` |
| `npm run test:integration --workspace @sanad/api` | Runs API integration tests (requires test PostgreSQL `TEST_DATABASE_URL`) |
| `cd apps/mobile && flutter analyze && flutter test` | Dart static analysis + Flutter unit/widget tests |

---

## 4. Coding Standards

- **Pure ESM TypeScript** in `packages/shared` and `apps/api` (`.js` extensions on relative imports under `NodeNext`).
- **Strict TypeScript** (`strict: true`, `noUncheckedIndexedAccess: true` where practical, zero `any` escapes without justification).
- **Formatting:** Prettier with single quotes, trailing commas, semicolons, 2-space indent, 100 char width.
- **Validation:** Zod v4 `z.strictObject()` at all external API boundaries.
- **Logging:** `pino` structured JSON logs; never use raw `console.log` inside API modules.
- **Commits / Migrations:** Never edit an already-applied migration SQL file; always create a new migration.
- **Git Push:** Never push remotely without explicit approval.

---

## 5. Adding a New Backend Module

1. Confirm the module belongs to the approved current phase in `docs/PHASES.md`.
2. Create `apps/api/src/modules/<name>/` with `<name>.module.ts`, `<name>.controller.ts`, `<name>.service.ts`, `<name>.schemas.ts`, and `__tests__/`.
3. Register granular permission codes in `packages/shared/src/rbac/permissions.ts` and update the seed catalog.
4. Annotate every controller endpoint with `@RequirePermissions(...)` and `@AllowedAccountTypes(...)` (deny-by-default).
5. Write unit tests for business invariants and integration tests covering `401`, `403`, validation `400`, happy path, and audit log emission.
6. Register the module in `AppModule`.
