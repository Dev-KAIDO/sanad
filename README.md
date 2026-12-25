# SANAD (سند) — Humanitarian Management Platform

> **Current Status:** Phase 1 — Engineering Foundation *(do not start Phase 2 without explicit approval)*

SANAD is a unified, centralized humanitarian management platform engineered for long-term growth, strong security, strict auditability, and an Arabic-first enterprise user experience.

---

## Architecture Overview

- **Backend (`apps/api`):** NestJS 12 (ESM) modular monolith + Prisma ORM 7 (`@prisma/adapter-pg`) + PostgreSQL 18 + Zod v4 + Argon2id + Pino + OpenAPI 3.1.
- **Web Admin (`apps/web`):** React 19 + Vite 8 + Tailwind CSS v4 (OKLCH design tokens) + self-hosted `IBM Plex Sans Arabic` + native RTL architecture.
- **Mobile (`apps/mobile`):** Flutter 3.47+ / Dart 3.13+ (Material 3, Arabic RTL foundation mirroring SANAD design tokens).
- **Shared (`packages/shared`):** Framework-agnostic TypeScript contracts, RBAC permissions catalog, pagination schemas, and Arabic name normalization utilities.
- **Infrastructure (`infrastructure/`):** Docker Compose (PostgreSQL 18 + API/Web profiles) and multi-stage Dockerfiles.

## Repository Structure

```text
sanad/
├── apps/
│   ├── api/            # NestJS 12 REST API (/api/v1) + Prisma 7 schema & migrations
│   ├── web/            # React 19 Arabic RTL administration app & design system gallery
│   └── mobile/         # Flutter mobile foundation
├── packages/
│   └── shared/         # Shared TS types, RBAC catalog, Zod v4 schemas, Arabic utils
├── infrastructure/     # Docker Compose & Dockerfiles
├── docs/               # Technical architecture, DB, security, design system, ADRs
└── scripts/            # Environment and verification scripts
```

## Quick Start

```bash
# 1. Install workspace dependencies
npm install

# 2. Copy env templates and configure secrets (see docs/DEVELOPMENT_GUIDE.md)
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env

# 3. Start PostgreSQL 18 (Docker Compose or local PostgreSQL 18 service)
docker compose -f infrastructure/docker-compose.yml up -d postgres

# 4. Generate Prisma client, migrate, and seed foundation data
npm --workspace @sanad/api exec prisma generate
npm --workspace @sanad/api exec prisma migrate deploy
npm --workspace @sanad/api run db:seed

# 5. Build shared package and start dev servers
npm run build --workspace @sanad/shared
npm run dev --workspace @sanad/api     # http://localhost:3000/api/v1 (docs: /api/docs)
npm run dev --workspace @sanad/web     # http://localhost:5173
```

## Documentation Index

| Document | Purpose |
|---|---|
| [AGENTS.md](./AGENTS.md) | Persistent engineering rules for AI agents & contributors |
| [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) | Modular monolith, dependency rules, module boundaries |
| [docs/DATABASE_DESIGN.md](./docs/DATABASE_DESIGN.md) | PostgreSQL 18, UUIDv7, migrations, indexing, Arabic normalization |
| [docs/SECURITY.md](./docs/SECURITY.md) | Auth, Argon2id, token rotation, RBAC, merchant isolation, OWASP |
| [docs/DESIGN_SYSTEM.md](./docs/DESIGN_SYSTEM.md) | OKLCH palette, typography, RTL layout, accessible UI components |
| [docs/PERFORMANCE_TESTING.md](./docs/PERFORMANCE_TESTING.md) | Scaling guardrails & large-dataset benchmark protocol |
| [docs/DEVELOPMENT_GUIDE.md](./docs/DEVELOPMENT_GUIDE.md) | Setup, commands, coding standards, adding modules |
| [docs/PHASES.md](./docs/PHASES.md) | Phase 1 deliverables & roadmap for Phases 2–6 |
| [docs/DECISIONS.md](./docs/DECISIONS.md) | Architecture Decision Records (ADR-001 to ADR-008) |

## Verification

```bash
npm run check:env
npm run typecheck
npm run lint
npm run format:check
npm run test
npm run build
cd apps/mobile && flutter analyze && flutter test
```
