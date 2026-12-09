#!/usr/bin/env bash
# Deploys a commit of je-solar-intake on the stage 0 server (deploy/README.md).
# Usage, from a clone at ~/je-solar-intake:  deploy/deploy.sh [git-ref, default origin/main]
set -euo pipefail

cd "$(dirname "$0")/.."
ref="${1:-origin/main}"
git fetch --quiet origin
git checkout --quiet --detach "$ref"
export IMAGE_TAG="$(git rev-parse --short=12 HEAD)"
cd deploy

if [[ ! -f .env ]]; then echo ".env is missing (see env.example)" >&2; exit 1; fi
if [[ "$(stat -c %a .env)" != "600" ]]; then echo ".env must be mode 600" >&2; exit 1; fi
set -a; . ./.env; set +a

echo "building ${IMAGE_TAG}"
docker compose build --pull migrate api liff staff

docker compose up -d --wait db
docker compose run --rm migrate
docker compose exec -T db psql -q -v ON_ERROR_STOP=1 -U je_owner -d je_solar \
  -v app_password="${APP_DB_PASSWORD}" < ensure-app-role.sql
docker compose up -d --wait api liff staff

echo "deployed ${IMAGE_TAG}"
docker compose ps
