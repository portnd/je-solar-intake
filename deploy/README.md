# Deploying on the stage 0 server

The app runs as its own Compose project, `je-solar-intake`, on the agency's stage 0 server
(ADR 0001 §12). It has its own PostgreSQL and volume. Only the API (`je-solar-api`) and the LIFF page
(`je-solar-liff`) join the shared Caddy network `sentinel-staging_sentinel_net`. The database is on an
internal network with no published port.

| Host                  | Serves                       |
| --------------------- | ---------------------------- |
| `survey.je.co.th`     | the LIFF page (nginx, :8080) |
| `api.survey.je.co.th` | the survey API (:8080)       |

`je.co.th`'s DNS is served by JE's host (Hostatom DirectAdmin, account `jeera`, DNS Management), not
DigitalOcean. The two A records were added there on 2026-12-09 and the app moved to the je.co.th
names the same day. The interim hosts `jesurvey.how.co.th` and `api.jesurvey.how.co.th` still work:
Caddy serves both names and `SURVEY_ORIGINS` allows both origins, so links opened before the move
keep working. They can be dropped once nothing uses them.

## First time

1. DNS: add A records `survey` and `api.survey` in the `je.co.th` zone, pointing to the server.
2. Clone the repository to `~/je-solar-intake`. Copy `deploy/env.example` to `deploy/.env`
   (`chmod 600`) and fill it in. Keep `BACKUP_PASSPHRASE` and `SEAL_KEYS` in the founder's password
   manager as well: without them, backups and sealed ids cannot be read.
3. Run `deploy/deploy.sh`.
4. Append `deploy/caddy.snippet` to `/home/tnd/kg/Caddyfile` (back the file up first). Validate it,
   then reload:
   `docker exec sentinel_caddy caddy validate --config /etc/caddy/Caddyfile && docker exec sentinel_caddy caddy reload --config /etc/caddy/Caddyfile`.
5. Add the backup to tnd's crontab (the line is at the top of `deploy/backup.sh`).

## Every release

Run `deploy/deploy.sh` (defaults to `origin/main`, or pass a ref). It builds the images tagged with the
commit, migrates the database, makes sure the API's login role exists, and waits for the containers to
report healthy.

## Restore

```bash
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_PASSPHRASE -in FILE.dump.enc \
  | docker compose exec -T db pg_restore -U je_owner -d je_solar --clean --if-exists
```

Backups stay on this server (the founder's no-added-cost rule). They protect against a bad migration or
a mistake, not against losing the server itself.
