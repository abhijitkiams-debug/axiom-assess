# ADR-001: Schema changes via `prisma db push` plus an idempotent backfill

- Status: Superseded by ADR-006 (2026-12-24)
- Date: 2026-12-03

## Context
Phase 1 (assessment operations) adds tables and columns and loosens two (`User.email`, `Question.category` become nullable). It also needs data filled in for existing rows (candidate login IDs). The app has no Prisma Migrate history: the container runs `prisma db push` on every start.

## Options Considered
1. Switch to Prisma Migrate now: real migration history and reviewable SQL; but needs a baseline of the current schema on every existing database and changes the boot process. A separate change.
2. Keep `db push`, make every change additive or loosening, and run an idempotent backfill script after it: no boot-process change and safe on existing data; no migration history.

## Decision
Option 2. `db push` runs without `--accept-data-loss`, so a destructive change fails loudly instead of dropping data. `scripts/backfill.ts` runs after it in `scripts/docker-entrypoint.sh` and only touches rows that still need filling.

## Consequences
- Schema changes in this phase must stay additive/loosening; anything destructive needs Prisma Migrate first.
- Moving to Prisma Migrate is recorded as technical debt (`specs/technical-debt/TECH_DEBT.md`).
- Adding a UNIQUE column to an existing table makes `db push` ask for `--accept-data-loss` even when the column is new and empty. Such columns are added first by `scripts/pre-push.sql` (idempotent, `IF NOT EXISTS`, run via `prisma db execute` before `db push`); any later unique column on an existing table needs an entry there too.
