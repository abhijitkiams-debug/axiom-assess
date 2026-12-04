# FEATURE SPECIFICATION

Status: Approved
<!-- Set to "Status: Approved" only after the human approves this spec.
     Code edits are blocked until then. Set "Status: Done" when shipped. -->

## 1. Feature Name
Production deploy: safe first start and an HTTPS compose stack for one free VM.

## 2. Problem
The plan in [docs/DEPLOYMENT.md](../../../docs/DEPLOYMENT.md) runs the existing
compose stack on one Oracle Always Free VM. Four things make today's stack
unsafe to put on the internet:
- The entrypoint runs `prisma/seed.ts` on every start. On an empty database it
  creates `admin@axiom.test` (Super Admin), college admins, staff and demo
  students, all with `SEED_PASSWORD` or the public default `Passw0rd!`, plus fake
  colleges, assessments and results.
- `docker-compose.yml` falls back to a public `AUTH_SECRET`, uses the DB
  password `iq`, turns on `SHOW_DEMO_ACCOUNTS` and sets `COOKIE_SECURE=false`.
- There is no HTTPS. Browsers allow the camera and microphone only on secure
  origins, so proctoring cannot work.
- The app publishes port 3100 directly.

## 3. User Story
As the platform owner,
I want to bring up a fresh production server with one command and sign in
with my own admin account,
So that no demo data or known password ever exists on the live site and
candidates get HTTPS with working camera and microphone.

## 4. Scope
### In Scope
- A switch that makes the seed skip all demo data.
- A first Super Admin created from environment variables on an empty
  database.
- `docker-compose.prod.yml` (an override of the base file) and a `Caddyfile`.
- An `.env.production.example` listing every production variable.
- Docs: DEPLOYMENT.md, SECURITY_REVIEW, CHANGELOG.

### Out of Scope
- Creating the Oracle account, VM, DuckDNS name, Brevo account or backups cron.
  These are manual steps in DEPLOYMENT.md, and the owner does them.
- CI/CD, image registry, multi-VM or managed database.
- The deactivated-session redirect loop (P2-2): it's a separate bug.
- A load-test script. It's a pre-drive step in DEPLOYMENT.md. A tiny script can
  follow as its own change if wanted.

## 5. Functional Requirements
FR-001: With `SEED_DEMO=0`, the seed does the following:
- creates the question bank (as today);
- creates the "Aptitude" subject (as today);
- creates the `platform` and `defaults` settings rows;
- creates nothing else: no colleges, users, assessments, attempts or results.

FR-002: With `SEED_DEMO=0`, `ADMIN_EMAIL` and `ADMIN_PASSWORD` set, and no users in
the database, the seed creates exactly one user:
- role SUPER_ADMIN, that email, name "Platform Administrator";
- `mustChangePassword: true`.

The existing login flow then sends this user to /account/password before
anything else.

FR-003: With `SEED_DEMO=0` and users already in the database, the seed creates
no users and changes no user, whatever the env says.

FR-004: When `SEED_DEMO` is unset or anything other than `0`, the seed behaves
exactly as today. Local Docker and dev stay unchanged.

FR-005: `docker-compose.prod.yml`, used as
`docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build`:
- **app:**
  - no published host port;
  - `SEED_DEMO=0`, `SHOW_DEMO_ACCOUNTS` off, `COOKIE_SECURE=true`;
  - `AUTH_SECRET`, `SETTINGS_KEY`, `DATABASE_URL`, `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `.env`;
  - `restart: unless-stopped`.
- **db:**
  - `POSTGRES_PASSWORD` from `.env`;
  - no published port;
  - `restart: unless-stopped`.
- **caddy:**
  - `caddy:2-alpine` on ports 80 and 443;
  - reverse-proxies `{$DOMAIN}` to `app:3100`;
  - a named volume keeps its certificates;
  - `restart: unless-stopped`.

FR-006: Compose refuses to start (`${VAR:?message}`) when `AUTH_SECRET`,
`SETTINGS_KEY`, `POSTGRES_PASSWORD` or `DOMAIN` is missing. The error names the
variable.

FR-007: `.env.production.example` lists every variable from FR-005/006 with
how to generate each (`openssl rand -base64 48`), and no real values.

## 6. Business Rules
BR-001: Production never creates an account with a password that's in the
repository or its docs.

BR-002: `ADMIN_PASSWORD` must be at least 10 characters, the app's existing
password rule. If it's shorter, the seed prints an error and exits non-zero,
the container stops, and nothing is created.

BR-003: Once the database has any user, `ADMIN_EMAIL` and `ADMIN_PASSWORD` are
ignored. Changing them later never resets anyone's password. The owner can
remove them from `.env` after the first start.

BR-004: The seed never prints `ADMIN_PASSWORD`. In demo mode it still prints the
demo password, as today.

## 7. User Journey
1. The owner sets up the VM and `.env` (DEPLOYMENT.md section 3), then runs the
   compose command.
2. Caddy gets a certificate for `<name>.duckdns.org`; the app seeds the question
   bank and the one admin.
3. The owner opens `https://<name>.duckdns.org/login`. There is no demo-accounts
   list. They sign in with `ADMIN_EMAIL` and `ADMIN_PASSWORD`, are sent to
   "Set your password", and choose a new one.
4. They land in the console with an empty platform. They add colleges, staff and
   SMTP settings, as today.

## 8. Edge Cases
- `SEED_DEMO=0` but `ADMIN_EMAIL` or `ADMIN_PASSWORD` is missing on an empty
  database: the seed creates no user and prints a clear warning ("No admin
  created: set ADMIN_EMAIL and ADMIN_PASSWORD"). The app still starts, and a
  restart with the variables set creates the admin.
- `ADMIN_EMAIL` is not a valid email: the seed exits non-zero with a clear
  error.
- Restart after the first boot: the seed is idempotent and nothing changes
  (FR-003).
- Restoring a backup into a fresh database: users exist, so no admin is created.
- A wrong `DOMAIN`, or DNS not yet pointing at the VM: Caddy keeps retrying
  the certificate. The site is unreachable over HTTPS until it works.
  DEPLOYMENT.md says to check DNS first.
- The base file's port 3100 must not leak through the override. Compose merges
  `ports`, so the override uses `!reset []`, which needs Compose 2.24 or later.
  DEPLOYMENT.md states that minimum.

## 9. Data Requirements
No schema change. The existing `User.mustChangePassword` and `Setting` rows are
used.

## 10. API Requirements
None. No endpoint changes.

## 11. Acceptance Criteria
AC-001: On an empty database with `SEED_DEMO=0` and valid admin variables, the
seed leaves the following, and nothing more:
- 1 user (SUPER_ADMIN, `mustChangePassword` true);
- 0 colleges, 0 assessments, 0 attempts;
- the question bank and the Aptitude subject.

AC-002: The same run a second time changes nothing (same counts and the same
password hash).

AC-003: With `SEED_DEMO=0` on a database that has users, no user is created or
changed even when `ADMIN_EMAIL` names a new address.

AC-004: Signing in as the bootstrap admin sends them to /account/password, and
the console opens only after the password is changed.

AC-005: With `SEED_DEMO` unset, an empty database still gets today's demo data
and accounts. Existing tests stay green.

AC-006: `ADMIN_PASSWORD` under 10 characters, or an invalid `ADMIN_EMAIL`, makes
the seed exit non-zero and creates no user.

AC-007: `docker compose -f docker-compose.yml -f docker-compose.prod.yml config`:
- fails and names the variable when any of `AUTH_SECRET`, `SETTINGS_KEY`,
  `POSTGRES_PASSWORD` or `DOMAIN` is missing;
- when all are set, publishes only ports 80 and 443 (from caddy), with no 3100
  and no 5432.

AC-008: On the merged config, the app's environment has `SEED_DEMO=0`,
`COOKIE_SECURE=true`, and `SHOW_DEMO_ACCOUNTS` not equal to `1`. The login page
shows no demo accounts.

AC-009: The seed output never contains `ADMIN_PASSWORD`.

## 12. Non-Functional Requirements
- **Security:** BR-001 to BR-004. `.env` is never committed (check that
  `.gitignore` covers `.env` and `.env.production`).
- **Reliability:** every service has `restart: unless-stopped`; the seed is
  idempotent.
- **Performance:** unchanged. Caddy adds negligible overhead.

## 13. Dependencies
- The `caddy:2-alpine` image, pulled only in production (no npm dependency).
- Docker Compose 2.24 or later on the VM, for `!reset`.

## 14. Open Questions
None blocking. Assumptions for you to confirm or correct:
1. The bootstrap admin is a SUPER_ADMIN, with the name "Platform
   Administrator", which can be edited later.
2. Production starts with the 3,000-question bank and the "Aptitude" subject,
   but no demo assessment.

## 15. Definition of Done
- AC-001 to AC-006 and AC-009 are covered by tests. The seed logic is split
  into a small pure decision function so it can be unit-tested without a
  database, and AC-001/002 are run once against a throwaway compose project
  (`-p`).
- AC-007/008 are checked with `docker compose config` and recorded in TESTS.md.
- `npm test`, typecheck, lint and build pass. The SECURITY_REVIEW entry and
  CHANGELOG are added.
