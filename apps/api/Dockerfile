# syntax=docker/dockerfile:1.7
# The survey API and its migration job (docs/adr/0001 §12). Build from the repository root:
#   docker build -f apps/api/Dockerfile --target api .
#   docker build -f apps/api/Dockerfile --target migrate .
ARG NODE_IMAGE=node:24.23.0-alpine@sha256:c20202e30389495313c0525dea9595a486ff2b09dda6bdf40bf95706e2498a54

FROM ${NODE_IMAGE} AS build
WORKDIR /repo
RUN corepack enable pnpm
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY packages/config/package.json packages/config/
COPY packages/db/package.json packages/db/
COPY packages/domain/package.json packages/domain/
COPY packages/kernel/package.json packages/kernel/
COPY packages/observability/package.json packages/observability/
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile --filter @je-solar/api... --ignore-scripts=false
COPY tsconfig.base.json turbo.json ./
COPY packages packages
COPY apps/api apps/api
RUN pnpm --filter @je-solar/api... run build
RUN pnpm --filter @je-solar/api deploy --prod --legacy /out/api \
 && pnpm --filter @je-solar/db deploy --prod --legacy /out/db

FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production
RUN apk add --no-cache tini
USER node
WORKDIR /app

FROM runtime AS migrate
COPY --from=build --chown=node:node /out/db /app
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "dist/cli/migrate-main.js"]

FROM runtime AS api
COPY --from=build --chown=node:node /out/api /app
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:8080/health/live').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "dist/main.js"]
