# ADR-007: Companies share one database, separated by Postgres

- Status: Accepted by the owner, 2026-12-24
- Date: 2026-12-24

## Context
Axiom will serve several companies and hold employee data. It has 365 data calls with no notion of a company. One missed filter would be a leak.

## Options Considered
1. Filter in the app only: the largest edit, and one mistake leaks.
2. Row-level security, with the company set on every query: safe, but adds round trips measured at 3.7 ms each on Railway.
3. Row-level security, with the company fixed on each connection: safe and almost free, but uses more connections as companies grow.
4. A database per company: strongest, but multiplies upgrades, backups and cost.

## Decision
Option 3. Each company has its own small set of connections, and Postgres hides other companies' rows. The app signs in as a login that does not own the tables and is not a superuser. Everything about choosing the connection lives in `src/lib/db.ts`.

This replaces the parts of ADR-003 where Super Admin and HR see everything: they now see everything **in their company**.

## Consequences
- A forgotten filter returns nothing instead of another company's data.
- Every new table needs a `companyId` and a policy; startup refuses to run without one.
- Room for about 5 other companies busy at once per process. Move to a shared pool before the fourth customer.
- Work without a session must name its company with `runAs`.
- **What the lock does not stop:** the app's login chooses its own company, so someone who can run their own SQL through the app, or who has its database password, can read any company. The app builds SQL only with parameters; keep it that way.
- Two exceptions: request limits are shared by all companies, and a certificate code or share link reveals which company it belongs to (to the app only).
