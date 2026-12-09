# Deploying on the stage 0 server

The app runs as its own Compose project, `je-solar-intake`, on the agency's stage 0 server
(ADR 0001 §12). It has its own PostgreSQL and volume. Only the API (`je-solar-api`), the LIFF page
(`je-solar-liff`) and the staff pages (`je-solar-staff`) join the shared Caddy network
`sentinel-staging_sentinel_net`. The database is on an internal network with no published port.

| Host                    | Serves                         |
| ----------------------- | ------------------------------ |
| `survey.je.co.th`       | the LIFF page (nginx, :8080)   |
| `staff.survey.je.co.th` | the staff pages (nginx, :8080) |
| `api.survey.je.co.th`   | the survey API (:8080)         |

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

## Staff pages (ADR 0003)

The staff pages are a separate static app on their own origin. Before the first deploy that
includes them:

1. DNS: add an A record `staff.survey` in the `je.co.th` zone (Hostatom), pointing to the server.
2. LINE Developers Console, LINE Login channel 2013073153: add a second LIFF app (size Full) with
   endpoint URL `https://staff.survey.je.co.th` and scope `openid`. Put its LIFF ID in
   `STAFF_LIFF_ID` in `deploy/.env`.
3. If `deploy/.env` sets `SURVEY_ORIGINS`, add `https://staff.survey.je.co.th` to it.
4. Deploy, then add the new `staff.survey.je.co.th` block from `deploy/caddy.snippet` to the
   Caddyfile and reload Caddy (as in step 4 above).
5. Add the first manager. They open `https://staff.survey.je.co.th`, sign in with LINE and copy the
   code the page shows. Then, on the server, in `~/je-solar-intake/deploy`:

   ```bash
   docker compose run --rm api node dist/cli/add-staff-main.js --code <code> --label <name>
   ```

   From then on a manager adds everyone else on the staff pages' team page.

## Every release

Run `deploy/deploy.sh` (defaults to `origin/main`, or pass a ref). It builds the images (API, LIFF page,
staff pages) tagged with the commit, migrates the database, makes sure the API's login role exists, and waits for the containers to
report healthy.

## Restore

```bash
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_PASSPHRASE -in FILE.dump.enc \
  | docker compose exec -T db pg_restore -U je_owner -d je_solar --clean --if-exists
```

Backups stay on this server (the founder's no-added-cost rule). They protect against a bad migration or
a mistake, not against losing the server itself.
