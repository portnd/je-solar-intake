# syntax=docker/dockerfile:1
# The JE Solar LIFF app (docs/adr/0002). Build from the repository root:
#   docker build -f apps/liff/Dockerfile \
#     --build-arg VITE_LIFF_ID=<liff id> --build-arg VITE_API_BASE_URL=https://<api host> \
#     [--build-arg IMAGERY_KEY=<ArcGIS key>] .
# The LIFF mock (VITE_LIFF_MOCK) is never set here and is cleared for the build.

ARG NODE_IMAGE=node:24.23.0-alpine3.24@sha256:da569d43a16b0fb87cfd57abdbf55e8bf7175a19683ebca4328bbddb68061a4c
ARG NGINX_IMAGE=nginxinc/nginx-unprivileged:1.30.6-alpine3.24@sha256:f5116ed4606f3eb015dd4a8e28cb9b351476dc0ad4bc6e9f93b19cec130cdf03

FROM ${NODE_IMAGE} AS build
ENV CI=true COREPACK_ENABLE_DOWNLOAD_PROMPT=0
WORKDIR /repo
RUN corepack enable
COPY . .
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile --filter "@je-solar/liff..."

ARG VITE_LIFF_ID
ARG VITE_API_BASE_URL
# Optional: the ArcGIS key for satellite tiles. It goes into nginx.conf only (nginx fetches the
# tiles for the page), never into the bundle: the build fails if it shows up there. Unset builds a
# street-map-only page. Not a VITE_ name on purpose, so Vite never sees it.
ARG IMAGERY_KEY=
# vite.config.ts checks both values (LIFF id format; an origin with no path). On top of that the
# image only ever talks to an https API, and the mock is unset whatever the environment says.
RUN case "${VITE_API_BASE_URL}" in \
      https://*) ;; \
      *) echo "VITE_API_BASE_URL must be an https origin" >&2; exit 1 ;; \
    esac \
 && case "${IMAGERY_KEY}" in \
      *[!A-Za-z0-9._-]*) echo "IMAGERY_KEY is malformed" >&2; exit 1 ;; \
    esac \
 && satellite="" && if [ -n "${IMAGERY_KEY}" ]; then satellite=1; fi \
 && env -u VITE_LIFF_MOCK -u VITE_IMAGERY_KEY -u IMAGERY_KEY VITE_SATELLITE="${satellite}" \
      pnpm --filter @je-solar/liff build \
 && if grep -rq "mock-id-token" apps/liff/dist; then echo "mock code in the bundle" >&2; exit 1; fi \
 && if [ -n "${IMAGERY_KEY}" ] && grep -rqF "${IMAGERY_KEY}" apps/liff/dist; then \
      echo "imagery key in the bundle" >&2; exit 1; \
    fi \
 && sed -e "s#__API_ORIGIN__#${VITE_API_BASE_URL}#g" -e "s#__IMAGERY_KEY__#${IMAGERY_KEY}#g" \
      apps/liff/nginx.conf > /tmp/default.conf \
 && if grep -qE "__API_ORIGIN__|__IMAGERY_KEY__" /tmp/default.conf; then exit 1; fi

FROM ${NGINX_IMAGE}
USER root
RUN rm -rf /usr/share/nginx/html/*
COPY --from=build /tmp/default.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/apps/liff/dist /usr/share/nginx/html
USER 101
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
