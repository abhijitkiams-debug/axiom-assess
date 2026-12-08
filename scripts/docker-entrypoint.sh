#!/bin/sh
# Prepares the database on every start (idempotent), then serves the app.
set -e
echo "[axiom] Applying database schema…"
npx prisma db execute --file scripts/pre-push.sql --schema prisma/schema.prisma
npx prisma db push --skip-generate
echo "[axiom] Backfilling login IDs…"
npx tsx scripts/backfill.ts
echo "[axiom] Seeding (skipped automatically if data already exists)…"
npx tsx prisma/seed.ts
echo "[axiom] Starting on http://localhost:${PORT:-3100}"
exec node scripts/serve.mjs # several processes on one port (WEB_CONCURRENCY)
