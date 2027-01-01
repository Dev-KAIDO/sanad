# SANAD API — Multi-stage production Dockerfile
FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/
COPY apps/web/package.json ./apps/web/

RUN npm ci --workspace=@sanad/shared --workspace=@sanad/api --include-workspace-root

COPY packages/shared ./packages/shared
COPY apps/api ./apps/api
COPY scripts/bootstrap-runtime-role.mjs ./scripts/bootstrap-runtime-role.mjs
COPY infrastructure/docker/postgres/02-audit-least-privilege.sql ./infrastructure/docker/postgres/02-audit-least-privilege.sql

RUN npm run build --workspace @sanad/shared && npm run build --workspace @sanad/api

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

RUN addgroup -S sanad && adduser -S sanad -G sanad

COPY --from=builder --chown=sanad:sanad /app/package.json /app/package-lock.json ./
COPY --from=builder --chown=sanad:sanad /app/node_modules ./node_modules
COPY --from=builder --chown=sanad:sanad /app/packages/shared/package.json ./packages/shared/
COPY --from=builder --chown=sanad:sanad /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder --chown=sanad:sanad /app/apps/api/package.json ./apps/api/
COPY --from=builder --chown=sanad:sanad /app/apps/api/dist ./apps/api/dist
COPY --from=builder --chown=sanad:sanad /app/apps/api/prisma ./apps/api/prisma
COPY --from=builder --chown=sanad:sanad /app/apps/api/prisma.config.ts ./apps/api/prisma.config.ts
COPY --from=builder --chown=sanad:sanad /app/apps/api/src/generated ./apps/api/src/generated
COPY --from=builder --chown=sanad:sanad /app/scripts/bootstrap-runtime-role.mjs ./scripts/bootstrap-runtime-role.mjs
COPY --from=builder --chown=sanad:sanad /app/infrastructure/docker/postgres/02-audit-least-privilege.sql ./infrastructure/docker/postgres/02-audit-least-privilege.sql

USER sanad
EXPOSE 3000

CMD ["node", "apps/api/dist/main.js"]
