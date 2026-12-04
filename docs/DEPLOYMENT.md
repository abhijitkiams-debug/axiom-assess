# DEPLOYMENT.md

Status: Draft plan (2026-12-04), not yet carried out. Target: free hosting for
50-300 candidates writing a test at the same time.

## 1. Environments
| Env | Where | URL | Notes |
|---|---|---|---|
| Local | Docker Desktop, `docker compose up` | http://localhost:3100 | Demo data, mailpit (`--profile dev`), public default secrets |
| Production | One Oracle Cloud "Always Free" ARM VM (Ampere A1), India region (Mumbai or Hyderabad) | `https://<name>.duckdns.org` | Same compose stack plus Caddy for HTTPS; no demo data |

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
| `AUTH_SECRET` | `openssl rand -base64 48` |
| `SETTINGS_KEY` | `openssl rand -base64 48` (encrypts the SMTP password and AI keys in the DB) |
| `COOKIE_SECURE` | `true` |
| `SHOW_DEMO_ACCOUNTS` | unset |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | first Super Admin, created only on an empty database; forced password change at first sign-in. Remove after the first start |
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
The entrypoint runs `prisma db push --skip-generate` on every start (ADR-001),
after `pre-push.sql`. Before a release that changes the schema:
1. Take a manual backup (section 5).
2. Release; check the logs for the push result. `db push` refuses data-loss
   changes unless forced; never pass `--accept-data-loss` in production.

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

**Monitoring.** A free UptimeRobot check on `https://<domain>/api/ping` every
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
