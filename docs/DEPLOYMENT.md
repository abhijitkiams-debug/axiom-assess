# DEPLOYMENT.md

Status: Draft plan (2026-12-04), not yet carried out. Target: 50-300
candidates writing a test at the same time.

**Chosen host (2026-12-04): Railway, paid plan. Follow section 8.** Sections
2-6 describe the free Oracle VM alternative and still apply to local Docker.

## 1. Environments
| Env | Where | URL | Notes |
|---|---|---|---|
| Local | Docker Desktop, `docker compose up` | http://localhost:3100 | Demo data, mailpit (`--profile dev`), public default secrets |
| Production | Railway (section 8): app service from the `Dockerfile` + Railway Postgres, Singapore region | `https://<name>.up.railway.app` | Railway terminates HTTPS; no Caddy; no demo data |
| Production (alternative) | One Oracle Cloud "Always Free" ARM VM (Ampere A1), India region (Mumbai or Hyderabad) | `https://<name>.duckdns.org` | Same compose stack plus Caddy for HTTPS; no demo data |

No separate staging. Before each hiring drive, rehearse on the production VM
with a throwaway compose project (`-p iqstage`) and a load test (section 5).

### Why this setup
- **Free and enough.** Always Free A1 gives up to 4 OCPU / 24 GB today. Oracle
  has announced a cut to about 2 OCPU / 12 GB (1,500 OCPU-hours and 9,000
  GB-hours a month). Plan for 2 OCPU / 12 GB: one Next.js process plus
  Postgres serves 300 candidates, because a candidate sends an answer every
  ~30 s, a heartbeat and the odd proctoring event. That's roughly 20-40
  requests a second at peak. Confirm with the load test.
- **No code change to the hosting model.** The app already ships as
  `Dockerfile` + `docker-compose.yml` with Postgres.
- **India region** keeps candidate personal data (resumes, photos) in India
  (DPDP Act).
- **Free domain and HTTPS.** A DuckDNS subdomain points at the VM; Caddy gets and
  renews a Let's Encrypt certificate itself. HTTPS is required: browsers only
  allow the camera and microphone on secure origins, so proctoring fails
  over plain HTTP.

### Free-tier risks
| Risk | Mitigation |
|---|---|
| Oracle reclaims "idle" Always Free VMs (CPU p95, network and memory all under 20% for 7 days); the VM sits idle between drives | Upgrade the account to Pay-As-You-Go (card on file, stays $0 while within Always Free limits). PAYG instances are not reclaimed. Set a $1 budget alert. |
| "Out of host capacity" when creating an A1 VM in the chosen region | Retry at quiet hours or with a smaller shape (1 OCPU / 6 GB) and resize later. PAYG accounts get capacity more readily. |
| A single VM is a single point of failure | Nightly backups (section 5); restore drill before the first drive; keep the drive window short and the pre-drive checklist strict. |
| Free SMTP daily caps | Brevo free: 300 emails/day. Send credential emails in batches over 1-2 days, or hand out credentials via the CSV download instead. |

## 2. Configuration
Set in `/opt/iq/.env` on the VM (mode 600, owned by root). Never commit it.

| Variable | Production value |
|---|---|
| `POSTGRES_PASSWORD` | `openssl rand -hex 24` (hex: it goes inside `DATABASE_URL`, which the override builds). Applies only when the DB volume is first created |
| `APP_DB_PASSWORD` | `openssl rand -hex 32`: password of the app's own limited database login, which keeps companies apart (ADR-007). Required: without it the app does not start and nothing is changed |
| `AUTH_SECRET` | `openssl rand -base64 48` |
| `SETTINGS_KEY` | `openssl rand -base64 48` (encrypts the SMTP password and AI keys in the DB) |
| `COOKIE_SECURE` | `true` |
| `SHOW_DEMO_ACCOUNTS` | unset |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | first Company Admin, created only on an empty database; forced password change at first sign-in. Remove after the first start |
| `SEED_DEMO` | `0` (set by docker-compose.prod.yml: no demo data) |
| `NODE_ENV` | `production` (already set by the image) |
| `ANTHROPIC_API_KEY` / AI settings | leave unset; AI stays off unless the business decides otherwise (resumes would be sent to a third party) |
| `DOMAIN` | `<name>.duckdns.org` (used by Caddy) |

SMTP (Brevo): set in the app under Settings → Email, not in env.
`smtp-relay.brevo.com:587`, STARTTLS, Brevo SMTP login and key. Verify the
sender address in Brevo first. Without our own domain there is no SPF/DKIM,
so some mail lands in spam: tell candidates to check spam, and keep the CSV
credential download as the fallback.

## 3. Build and Release
One-time VM setup:
1. Oracle Cloud account → upgrade to PAYG → budget alert.
2. Create the VM: Ampere A1, 2 OCPU / 12 GB, Ubuntu 24.04 (arm64), 100 GB boot
   volume (of the 200 GB free). Add your SSH key.
3. Networking: in the VCN security list allow inbound 22 (your IP only), 80,
   443. On the VM, open 80/443 in iptables too (Oracle's Ubuntu image blocks
   them by default).
4. Install Docker Engine + compose plugin (Compose 2.24 or later). Add a 4 GB swap file.
5. DuckDNS: create `<name>`, point it at the VM's public IP (reserve the IP so it
   never changes).
6. `git clone` the repo to `/opt/iq`, create `.env` (section 2).

Production compose: `docker-compose.prod.yml` overrides the base file
(copy `.env.production.example` to `.env` and fill it in):
- `app`: no published port (only Caddy reaches it), env from `.env`,
  `restart: unless-stopped`.
- `db`: password from `.env`, no published port, `restart: unless-stopped`.
- `caddy`: `caddy:2-alpine`, ports 80/443, `Caddyfile` =
  `{$DOMAIN} { reverse_proxy app:3100 }`, volumes for `/data` (certificates).
- `mailpit` never runs (it's behind `--profile dev`).

Release:
```bash
cd /opt/iq && git pull
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
docker compose logs -f app   # wait for "Ready"
```
Build on the VM (arm64). Record the release in CHANGELOG.md and tag the commit.
Never release during a drive.

## 4. Database Migrations
The entrypoint runs `scripts/migrate.mjs` on every start (ADR-006). It applies
new files in `prisma/migrations`, in order, once each. A database from before
migrations is adopted only if it matches the schema exactly; otherwise startup
stops, nothing is changed and the differences are in the log.
Before a release that changes the schema:
1. Take a manual backup (section 5).
2. Run `scripts/numbers.sql` (read-only) against the database and keep the output.
3. Release; check the logs for the migration result. A failed migration changes
   nothing and the old version keeps serving.
4. Run `scripts/numbers.sql` again and `diff` the two. Only tables people used in
   between may differ.

Each migration from `2_companies` on has an `undo.sql` beside it. Redeploy the
previous version first; run the undo only if the change itself must go.

Undo the newest first (`6_everyone`, then `5_moving_in`, and so on). `6_everyone`
is refused while anyone has an employee sign-in: the previous version cannot read
that role. Going back then means moving those people off it first, so prefer
fixing forward once employees have sign-ins.

If a start was killed in the middle of a migration, the previous version refuses
to start with error P3009. Starting the new version again clears it. To go back
instead, run `npx prisma migrate resolve --rolled-back <migration>` first.

The lock (`3_lock`, ADR-007) adds three rules:
- `DATABASE_URL` stays the owner's address. The start script uses it only to
  migrate, then switches to the limited login `axiom_app`. If a table has no
  lock, or the login is too strong, the app refuses to start and says why.
  A leftover copy of a table or a view in `public` counts, so remove it first.
- One install per Postgres server: `axiom_app` belongs to the whole server, and
  a second install would overwrite its password.
- Stop every release 3 container before running its `undo.sql`; any start of
  release 3 puts the lock back.

To change the schema: edit `schema.prisma`, create the migration with
`npx prisma migrate dev --name <what>` against a local database, and review the
SQL. Never run `prisma db push` against a database you keep.

## 5. Operations
**Backups.** Nightly cron on the VM:
```bash
docker compose exec -T db pg_dump -U iq -Fc iqplatform > /opt/iq/backups/iq-$(date +%F).dump
```
Keep 7 daily copies locally and upload each to an Oracle Object Storage bucket
(20 GB Always Free) with `oci os object put`. Proctoring snapshots and resumes live in
Postgres. Expect about 1.2 MB per candidate-hour, so about 360 MB for a
300-candidate drive, which fits easily. Do a restore drill once on a
throwaway project before the first drive.

**Monitoring.** A free UptimeRobot check on `https://<domain>/login` every
5 min, alerting by email. `docker compose logs` for errors. `htop` and
`docker stats` during a drive.

**Pre-drive checklist (each drive):**
1. Load test the day before: 300 simulated candidates (k6 or autocannon from a
   laptop) doing login → start → answer every 30 s → heartbeat. Pass: p95 under
   1 s, no 5xx, CPU under 80%.
2. Backup taken that morning.
3. SMTP test email from Settings.
4. One real candidate run-through on a phone and a laptop (camera, mic,
   full screen).
5. No release in the 24 h before the drive.

## 6. Rollback
- **Bad release, no schema change:** `git checkout <previous tag>` and the same
  `up -d --build`.
- **Bad release with a schema change:** stop the app, restore the morning's
  dump (`pg_restore --clean -d iqplatform`), check out the previous tag, start.
- **VM lost:** create a new VM (section 3), restore the latest dump from Object
  Storage, and repoint DuckDNS to the new IP. Target: under 1 hour.
- **Restoring onto a new Postgres server** (any host): a dump does not carry the
  site's limited login. Create it first, and restore without `--no-acl`, or the
  next migration fails with `role "axiom_app" does not exist` (rehearsed 2026-12-25):
  `CREATE ROLE axiom_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOINHERIT;`
  The site sets its password from `APP_DB_PASSWORD` when it starts.

- **From release 22 (interview times) back to 21:** run
  `prisma/migrations/9k_interview_times/release-held.sql` first, since release 21
  can't open a page with a held time; redeploy release 21; run the script once
  more. Booked interviews stay. The new database otherwise suits release 21.
- **From release 24 (mandates) back to 22:** run
  `prisma/migrations/9l_mandates/before-release-22.sql` first. Release 22 doesn't
  know recruiters, and would show open mandates on the public jobs page. The
  script switches recruiters off (one who is also an employee keeps their own
  record) and puts open mandates on hold. Redeploy release 22, then run the
  script once more. Nothing is lost; with release 24 back, make them recruiters
  again on Users and open the mandates. `undo.sql` is refused once there is
  anything to lose.
- **From release 37 (the frame) back to 36:** redeploy `d74b5c2`. No database change, so nothing else.
- **From release 36 (employee profiles and papers) back to 35:** redeploy `5abcde0`;
  it runs on the new database. About, employees' papers and further details stay in
  the database, out of sight, and aren't deleted on their day meanwhile. Count who
  that is: `select count(*) from "EmployeeIdentity"` and `"EmployeeProfile"`.
  `9t_employee_profile/undo.sql` is refused while anybody has any of it.
- **From release 35 (applying and the long form) back to 34:** redeploy `b909646`;
  it runs on the new database. The short form is back, and answers stay in the
  database, out of sight. Release 34 deletes whole people on time, but where it
  keeps somebody and only clears their details, it doesn't know the new ones;
  release 35 clears those when it is back. Private links of people who left a
  profile don't open meanwhile. `9s_apply_form/undo.sql` is refused once anybody
  answered, or HR set the form or a job's facts.
- **From release 34 (people with experience) back to 32:** first count who has no
  job yet: `select count(*) from "Prospect"`. Then redeploy `47359b7`; it runs on
  the new database. Those people stay in the database but are out of sight, and
  release 32 doesn't delete them on their day (`"deleteOn"`), so go forward again or
  delete them by hand before then. `9r_prospects/undo.sql` is refused while there is
  one, or an applicant with one of the five facts.
- **From release 33 (roles of your own) back to 31:** nobody has a company-made
  role yet: just redeploy release 31, `fdccda5`; it ignores the new tables. Somebody has:
  run `prisma/migrations/9q_roles/before-going-back.sql`, redeploy at once, and
  run it once more. Those accounts become employees where they are employees,
  and are switched off otherwise; nobody gains anything. Roles and what each was
  given stay. With release 33 back, give them their role on Users and switch
  them on. `9q_roles/undo.sql` is refused while there is such an account or role.
- **From release 31 (the timeline) back to 30:** redeploy `ef3a8a4`; it runs on
  the new database. Added documents and promotion letters stay, and show there
  as plain letters. Field hiring is off again there until it is switched on in
  Settings. `9p_story/undo.sql` is refused once there is a promotion or an added
  document.
- **From release 30 (the agent) back to 26:** redeploy `c5f07e7`; it runs on the
  new database and leaves the three new tables alone. `9o_agent/undo.sql` takes
  them away, but refuses once there are messages or work numbers to lose.
- **From release 26 (papers) back to 25:** redeploy release 25; it runs on the
  new database and shows nothing of papers, which stay sealed. People waiting at
  Selection form show at Offer. Release 25 doesn't delete papers on their day:
  don't stay on it for long once papers have been switched on. `undo.sql` is
  refused once there is a yes, a paper, a pack or a mandate that asks for a
  verification.
- **From release 25 (field offers) back to 24:** redeploy release 24; it runs on
  the new database, and what was recorded stays. Release 24 takes everyone an
  agency employs for your own people, for leave and attendance too:
  `prisma/migrations/9m_field_offers/off-role-people.sql` lists them. It counts
  a place as filled when an offer is accepted, as before. `undo.sql` is refused
  once there is a salary, an off-role person, a first visit or a replacement.

## 7. Go-live code changes
Spec: [specs/features/production-deploy/SPEC.md](../specs/features/production-deploy/SPEC.md) (Done 2026-12-04).
Built and verified: `SEED_DEMO=0` + bootstrap admin, `docker-compose.prod.yml`,
`Caddyfile`, `.env.production.example`. Seed runs and first sign-in checked on a
throwaway stack (specs/features/production-deploy/TESTS.md). Caddy's certificate
is first checked on the VM, since it needs the public domain.

After the first sign-in: set the support email and certificate signatory in
Settings, and rename or remove the "Aptitude" demo subject if not wanted.

Still open: the deactivated-session redirect loop (P2-2, SECURITY_REVIEW). Fix it
before go-live if staff accounts will be deactivated during drives.

## 8. Railway (chosen host)
Railway builds the repo's `Dockerfile`, runs it behind its own HTTPS edge, and
hosts Postgres next to it. `docker-compose.prod.yml` and the `Caddyfile` are not
used here. Everything the app keeps (users, attempts, snapshots, resume files)
is in Postgres, so the app service needs no volume.

### 8.1 Plan check: email
Railway blocks outbound SMTP (ports 25, 465, 587, 2525) on Free, Trial and
**Hobby**; it is open on **Pro** and above
([docs](https://docs.railway.com/networking/outbound-networking)). The app only
sends mail over SMTP (nodemailer).
- **Pro:** Brevo SMTP works as in section 2 (`smtp-relay.brevo.com:587`). If it
  still times out after upgrading, redeploy the app service.
- **Hobby:** credential and invite emails will fail. Hand out credentials with
  the CSV download, or upgrade to Pro. Sending through an HTTPS email API
  (Brevo or Resend) would need a code change and its own spec.

### 8.2 Set up the project (once)
1. GitHub access: Railway must see the private repo
   `abhijitkiams-debug/axiom-assess`. On GitHub (as `abhijitkiams-debug`):
   Settings → Applications → Installed GitHub Apps → Railway → Configure →
   Repository access → add `axiom-assess`. Otherwise Railway shows "Could not
   load branches".
2. New project → **Deploy from GitHub repo** → `axiom-assess`, branch `main`.
   Railway finds the `Dockerfile` at the root and builds it.
3. In the same project: **+ New → Database → PostgreSQL**. Name it `Postgres`.
4. Both services → Settings → **Region: Southeast Asia (Singapore)**, the
   closest to India. Railway has no India region: candidate data (photos,
   resumes) is stored in Singapore. Confirm this with whoever owns DPDP
   compliance before the first drive.
5. App service → Settings:
   - **Healthcheck path:** `/login`, timeout 300 s (kept in
     `.railway/railway.ts`, section 8.7). Not `/api/ping`: every `/api/*` route
     except login and logout returns 401 without a session, and the first
     deploy failed on that. The first start seeds 3,000 questions before the
     server listens.
   - **Networking → target port 3100**, matching the `PORT` variable below.
   - **Replicas: 1.** Login rate limits and the proctoring de-bounce live in
     process memory; a second replica would split them. Scale up instead
     (vCPU and memory), not out.
   - **Networking → Generate Domain** (gives `https://<name>.up.railway.app`;
     HTTPS is required for camera and microphone). A custom domain can be
     added here later.
   - Do not set a custom start command: the image's entrypoint
     (`scripts/docker-entrypoint.sh`) applies the schema, back-fills, seeds,
     then starts on Railway's `PORT`.

### 8.3 Variables (app service → Variables)
| Variable | Value |
|---|---|
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` (reference variable; private network, no public DB port needed) |
| `APP_DB_PASSWORD` | `openssl rand -hex 32`: password of the app's own limited database login (ADR-007). Add it **before** deploying release 3: without it the new version does not start, nothing is changed and the old one keeps serving. To change it later, set a new value and redeploy |
| `AUTH_SECRET` | `openssl rand -base64 48` |
| `SETTINGS_KEY` | `openssl rand -base64 48`. Never change it later: it decrypts the stored SMTP password and AI keys |
| `COOKIE_SECURE` | `true` |
| `SEED_DEMO` | `0` (no demo data) |
| `SHOW_DEMO_ACCOUNTS` | `0` |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | first Company Admin (password 10+ characters), created only while the database has no users; forced change at first sign-in. Delete both variables after the first successful sign-in |
| `ANTHROPIC_API_KEY` | leave unset (AI off; resumes stay on our hosting) |

| `PORT` | `3100`, so the app port and the domain's target port are fixed and match |

`NODE_ENV` is set by the image; don't add it.

Optional, for capacity (concurrent-load):
| Variable | Default | Meaning |
|---|---|---|
| `WEB_CONCURRENCY` | CPU count, at most 4 | Node processes serving the app (`scripts/serve.mjs`); only worker 1 runs background timers |
| `DB_POOL_SIZE` | `10` | Database connections per process for our own company. Each process adds 3 shared ones and up to 10 for other companies, so keep `WEB_CONCURRENCY × (DB_POOL_SIZE + 13)` under Postgres' `max_connections` (100 on Railway; 4 × 23 = 92). A `connection_limit` in `DATABASE_URL` is ignored |

Each process uses ~300 MB, so 4 need ~1.2 GB of the plan's memory. Rate limits live in Postgres (`RateLimit`),
so they hold across processes. Client IPs come from `x-forwarded-for`, which Railway's proxy sets (checked
2026-12-08); behind a proxy that passes a client's own header through, the per-IP login limit would be
bypassable. Load testing: `scripts/loadtest/README.md`.

### 8.4 First deploy and checks
1. Deploy. The log should show `[axiom] Applying database schema…`, the
   3,000-question bank, `Created Company Admin <email>`, then `Ready`.
2. Open the Railway URL: the login page shows no demo accounts. Sign in with
   `ADMIN_EMAIL` and the temporary password; you must land on "Set your
   password".
3. Delete `ADMIN_EMAIL` and `ADMIN_PASSWORD` from Variables (this redeploys;
   the seed skips because users exist).
4. **Client IP check (rate limiting).** Login rate limits and the audit log
   read the first `X-Forwarded-For` entry. Railway says its edge overwrites
   that header with the real client IP, but users have reported edge IPs in
   it. Check once: `curl -s -X POST https://<name>.up.railway.app/api/auth/login
   -H 'content-type: application/json' -H 'X-Forwarded-For: 203.0.113.9'
   -d '{"identifier":"<admin email>","password":"<current password>"}'`, then
   in Railway open the Postgres service → Data → query
   `select meta, "createdAt" from "AuditLog" where action = 'login' order by "createdAt" desc limit 1;`
   (the console's audit log does not show IPs). `meta.ip` must be your real
   IP, not `203.0.113.9`. If it shows the fake one, stop and fix
   this before a drive (the per-IP login limit could be bypassed).
5. Settings → Email (Pro only, see 8.1): Brevo SMTP, then send a test email.
   Also set the support email and certificate signatory; rename or remove
   the "Aptitude" demo subject if not wanted.
6. Run the pre-drive checklist (section 5) against the Railway URL, including
   the load test (`k6`/`autocannon` with 300 virtual candidates). Watch the
   app service's CPU and memory graphs and raise its limits if needed.

### 8.5 Releases, backups, rollback
- **Release:** push to `main`. Railway rebuilds and redeploys; each start
  applies new migrations (section 4) and skips seeding.
  Don't push during a drive: a redeploy restarts the app.
- **Backups:** turn on backups for the Postgres service (its Backups tab,
  where the plan offers it) and, before every drive, take a manual dump:
  `pg_dump "<Postgres public URL>" -Fc -f iq-$(date +%F).dump` (enable the
  Postgres TCP proxy only for the dump, then remove it).
- **Rollback:** Deployments tab → previous deployment → Redeploy. Schema
  changes are additive, so an older image runs against a newer
  schema; for data problems restore the latest dump with `pg_restore --clean`. On a new
  Postgres server, create the login first (section 6).

### 8.6 Differences from the VM plan
| Topic | Oracle VM (sections 2-6) | Railway |
|---|---|---|
| HTTPS | Caddy + DuckDNS | Railway edge, `*.up.railway.app` |
| Secrets | `/opt/iq/.env` | Railway Variables |
| Database password | `POSTGRES_PASSWORD` in `.env` | Managed by Railway, referenced via `${{Postgres.DATABASE_URL}}` |
| Data location | India region | Singapore |
| Email | Brevo SMTP | Brevo SMTP on Pro only |
| Client IP | Caddy replaces `X-Forwarded-For` | Railway edge; verify once (8.4 step 4) |
| Cost | $0 (Always Free) | Usage-based on the paid plan |

### 8.7 Railway settings file (`.railway/railway.ts`)
The deploy settings live here. They replaced `railway.json`, removed 2026-12-26
(Railway stops reading that file on 2027-01-01). Spec:
[railway-iac](../specs/features/railway-iac/SPEC.md).

Railway reads `.railway/railway.ts` only when someone runs `railway config plan`
or `railway config apply`, never during a deploy. It covers the `axiom-assess`
service only, and variables are unmanaged: keep setting those in Railway.

**Look (changes nothing).** The npm package is not saved to `package.json`, and
`npm ci` removes it, so install it first:
```bash
npm install --no-save railway@3.26.0
railway config plan --verbose
```
Stop if the plan shows anything to destroy, or any change to Postgres, a volume,
a variable or the domain.

**Change a setting (needs the owner's OK; not during a release or a drive).**
1. Edit `.railway/railway.ts` and `tests/unit/railway-settings.test.ts`.
2. Check that GitHub `main` is the version already live: `apply` deploys it when
   a setting changes (seen 2026-12-26).
3. Run the plan. It should show only your change.
4. `railway config apply`, then run the plan again: it should show no changes.
   Wait for the deploy to succeed and open `/login`.

If you regenerate the file with `railway config migrate`, put the restart policy
back: the generator drops it.

**Undo.**
- A setting is wrong: correct the file and apply, or change it in the Railway
  dashboard (service, Settings).
- A bad version is live: Deployments, previous deployment, Redeploy.
