#!/usr/bin/env bash
# Nightly encrypted dump of the survey database, kept 14 days on this server (ADR 0001 §12).
# crontab (user tnd):  17 3 * * * $HOME/je-solar-intake/deploy/backup.sh >> $HOME/je-solar-backups/backup.log 2>&1
set -euo pipefail

cd "$(dirname "$0")"
# Compose needs the image tag to read the file; the running commit's is the right one.
export IMAGE_TAG="${IMAGE_TAG:-$(git rev-parse --short=12 HEAD)}"
set -a; . ./.env; set +a
dir="${BACKUP_DIR:-$HOME/je-solar-backups}"
mkdir -p "$dir"
chmod 700 "$dir"
umask 077

file="$dir/je_solar-$(date -u +%Y%m%dT%H%M%SZ).dump.enc"
docker compose exec -T db pg_dump -U je_owner -d je_solar --format=custom --no-owner \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_PASSPHRASE -out "$file"
# An empty or tiny file means the dump failed even if the pipe did not say so.
if [[ "$(stat -c %s "$file")" -lt 1024 ]]; then echo "backup too small: $file" >&2; exit 1; fi
find "$dir" -name 'je_solar-*.dump.enc' -mtime +14 -delete
echo "$(date -u +%FT%TZ) ok $file"
