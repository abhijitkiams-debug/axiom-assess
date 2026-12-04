# DESIGN — Production deploy

Technical design for [SPEC.md](SPEC.md) (Approved 2026-12-04).

## 1. Affected Modules
| Module | Change |
|---|---|
| `src/lib/seed-mode.ts` (new, pure) | `seedPlan(env, userCount)` decides what the seed does: `demo` (today's behaviour), `skip` (users exist), `admin` (create the bootstrap admin), `no-admin` (variables missing: warn). Validates `ADMIN_EMAIL` (zod email) and `ADMIN_PASSWORD` (10+ chars) only when it would create the admin; throws otherwise. |
| `prisma/seed.ts` | After the question bank and Aptitude subject, call `seedPlan`. Any plan but `demo` creates the `platform`/`defaults` settings (`skipDuplicates`) and, for `admin`, one SUPER_ADMIN with `mustChangePassword: true`, then returns. `demo` runs today's code unchanged. |
| `docker-compose.prod.yml` (new) | Override: app with `ports: !reset []`, `SEED_DEMO=0`, `COOKIE_SECURE=true`, `SHOW_DEMO_ACCOUNTS=0`, required secrets via `${VAR:?}`; db password from env; `caddy:2-alpine` on 80/443; `restart: unless-stopped` everywhere. |
| `Caddyfile` (new) | `{$DOMAIN} { encode gzip; reverse_proxy app:3100 }` |
| `.env.production.example` (new), `.gitignore` | Variable list; ignore `.env.production`. |

## 2. Data Changes
None.

## 3. API Contracts
None.

## 4. Security
- No known password ever reaches production (BR-001); the bootstrap password is one-use (forced change) and never logged.
- App and DB are reachable only through Caddy (HTTPS).
- `POSTGRES_PASSWORD` is used inside `DATABASE_URL`, so the example generates it as hex (no URL-unsafe characters).
- `POSTGRES_PASSWORD` only applies when the volume is first created (fresh VM: fine).

## 5. Backward Compatibility
`SEED_DEMO` unset keeps local Docker and dev exactly as today.

## 6. Alternatives Considered
- A separate prod seed script: duplicates the question-bank code. Rejected.
- A one-time setup page in the app: new UI and a window where anyone could claim the admin. Rejected.
