#!/bin/sh
# Prepares the database on every start (idempotent), then serves the app.
set -e
case "$APP_DB_PASSWORD" in *[!A-Za-z0-9_+/=.~-]*) usable=no ;; *) usable=yes ;; esac # the same rule as app-login.mjs
if [ "${#APP_DB_PASSWORD}" -lt 24 ] || [ "$usable" = no ]; then # checked first, so a missing or unusable one changes nothing
  echo "[axiom] Set APP_DB_PASSWORD (24 or more letters and digits; openssl rand -hex 32). Nothing was changed." >&2
  exit 1
fi
echo "[axiom] Applying database schema…"
node scripts/migrate.mjs # reviewed migrations in prisma/migrations (ADR-006)
# From here on only the app's limited login: it reads one company at a time and cannot switch the lock off (ADR-007).
APP_URL="$(node scripts/app-login.mjs)"
export DATABASE_URL="$APP_URL"
unset APP_DB_PASSWORD APP_URL
echo "[axiom] Backfilling login IDs…"
npx tsx scripts/backfill.ts
echo "[axiom] Seeding (skipped automatically if data already exists)…"
npx tsx prisma/seed.ts
echo "[axiom] Starting on http://localhost:${PORT:-3100}"
exec node scripts/serve.mjs # several processes on one port (WEB_CONCURRENCY)
