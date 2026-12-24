# ADR-006: Reviewed migrations instead of `prisma db push`

- Status: Accepted by the owner, 2026-12-24. Supersedes ADR-001 (live since 2026-12-24)
- Date: 2026-12-24

## Context
Startup applies the schema with `prisma db push`. Adding companies needs policies, functions and changed unique keys, which `db push` cannot express. It also breaks rollback: an older version refuses to start once newer columns exist.

## Options Considered
1. Keep `db push` plus hand-written SQL: no history, and rollback stays broken.
2. Prisma Migrate: each change is a reviewed SQL file, applied once and in order. Needs a one-time baseline.

## Decision
Option 2. The current schema becomes migration `0_init`. On a database that already has the tables, startup marks it as applied only if the database matches the schema exactly; any difference stops the release. Each later migration comes with a tested undo script.

## Consequences
- The switch ships alone, before any schema change.
- `scripts/pre-push.sql` is retired; its result is part of the baseline.
- Closes TECH_DEBT item 1 and makes item 10 possible.
