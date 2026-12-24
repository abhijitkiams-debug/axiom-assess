#!/bin/sh
# Prepares the database on every start (idempotent), then serves the app.
set -e
echo "[axiom] Applying database schema…"
node scripts/migrate.mjs # reviewed migrations in prisma/migrations (ADR-006)
echo "[axiom] Backfilling login IDs…"
npx tsx scripts/backfill.ts
echo "[axiom] Seeding (skipped automatically if data already exists)…"
npx tsx prisma/seed.ts
echo "[axiom] Starting on http://localhost:${PORT:-3100}"
exec node scripts/serve.mjs # several processes on one port (WEB_CONCURRENCY)
