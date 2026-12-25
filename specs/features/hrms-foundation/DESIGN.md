# DESIGN: HRMS foundation

Status: Approved by the owner, 2026-12-24. Spec: [SPEC.md](SPEC.md) (approved 2026-12-24). Plan: [PLAN.md](PLAN.md).
Decisions: [ADR-006](../../../docs/decisions/ADR-006-prisma-migrate.md), [ADR-007](../../../docs/decisions/ADR-007-company-separation.md).

Part A is designed in full. Part B is designed to the level that Part A must not block; its screens and tasks are detailed once Part A is live.

## 1. The idea
**The database connection knows which company it belongs to.** Postgres then hides every other company's rows, whatever the query says. The app does not have to remember.

Tested on 2026-12-24 on throwaway Postgres 16 and 18 (live runs 18.7) with this schema and Prisma 6, using College, User and Subject:

| Test | Result |
|---|---|
| Company B lists, opens or updates company A's record | 0 rows, not found, 0 changed |
| No company known, through Prisma and raw SQL | 0 rows |
| Company B links a user to company A's college | Refused by the database |
| Company B moves its row into company A | Refused |
| Create with no company given | Lands in the caller's company; refused when there is none |
| Read-only connection (support access) | Reads work, writes refused |
| Today's code against the new columns | Works; new rows land in our company |
| A superuser database login | **Ignores the lock** and sees everything |

The last row matters most. The local app signs in to Postgres as a superuser, and so does the live app on Railway (confirmed 2026-12-24). The app must stop using that login, or the lock does nothing.

**Speed.** Setting the company on the connection took 0.33 ms a query, against 0.29 today. Setting it on every query took 0.85, because it adds round trips. On Railway a round trip was measured at 3.7 ms (concurrent-load/TESTS.md), so the second way would add roughly 10 ms to each query. We use the first. These are local figures; the load test decides.

## 2. Affected modules (Part A)

| Piece | Change |
|---|---|
| `src/lib/db.ts` | `prisma` resolves to the current company's client. `runAs(companyId, fn)` for work without a session. `sys` for the few tables with no company |
| `src/lib/session.ts`, `src/lib/auth.ts` | Session carries `companyId`. `getSession` also checks that the company is active |
| `src/lib/company.ts` (new) | Look up a company by address; list companies for background jobs |
| Login route, `src/middleware.ts` | Company from the sign-in address |
| `src/app/c/[slug]/login` (new) | The existing sign-in form, for one company |
| `src/app/platform` (new) | Platform Owner: companies, counts, support access |
| `src/instrumentation.ts`, `src/lib/retention-server.ts` | Hourly clean-up runs once per company |
| Certificate and share pages | Find the company from the code, then read as that company |
| `prisma/`, `scripts/docker-entrypoint.sh` | Migrations; separate database login for the app |

The other files that import `prisma` keep their queries. That is deliberate: hand-editing 365 calls is 365 chances to miss one. The exceptions are lookups by email, login ID, college code, subject name, job role name and setting key, which are no longer unique alone. The type checker finds each one.

### How `prisma` finds the company
1. Inside `runAs`, that company.
2. Otherwise, the signed session cookie, verified again on the server.
3. Otherwise it throws. It never falls back to everyone.

Sessions issued before the release carry no company. They count as ours, so nobody is signed out mid-test. That rule is removed in the last release, more than 10 hours later, when every old session has expired.

One Prisma client is kept per company in use. A test fails the build if any app file other than `db.ts` creates a client, or any file outside a short list uses `sys`.

### Connections
Railway allows 100. With 4 processes: ours keeps 10 each (as today), `sys` 3 (raised from 1 in review: every sign-in and test start uses it), and up to 5 other companies at 2 each: 4 × 23 = 92. An idle company's client closes after a minute. If all 5 are busy, a sixth company's request gets "busy, try again" and is logged. During a release the old and new versions briefly overlap, so releases stay outside test hours, as they are now.

That is enough for the first customers, not for dozens. **Before the fourth customer**, move to one shared pool; only `db.ts` changes. That second step has not been tested.

## 3. Data changes (Part A)

**`Company`**: id, name, slug (unique), status, timeZone, createdAt. Ours has the fixed id `home`. A built-in `platform` company holds the Platform Owner accounts and Axiom's shared question bank. Reusing a company for this means sign-in, passwords and audit need no second copy.

**`SupportAccess`**: companyId, requestedById, reason, minutes, approvedById, approvedAt, expiresAt, endedAt.

**`companyId` on 27 of the 29 tables**, including child tables, so each check is one comparison and not a join. The two without are `RateLimit` and `PilotRequest`. Pilot requests are readable only by our company, as now.

- Existing rows get `home` through a constant column default. Postgres does this instantly, with no row-by-row update to stop halfway.
- New rows take the connection's company. The database checks it on insert and update.
- **Unique per company:** User email and loginId, College code, Subject name, JobRole name, Question code. `Setting` is keyed by company and key, so the spec's CompanySetting needs no table of its own.
- **Still unique everywhere:** certificate codes and share tokens. They are random, and public pages look them up.
- **Links:** a trigger refuses a link to a record the caller cannot see. Prisma's own foreign keys stay. Question IDs inside stored papers and mixes are JSON, which the database cannot check; the app already looks them up through queries, which are locked.
- `dsa_variant_seq` moves into a migration, since the app login may no longer create objects. It stays one sequence; it only spreads variants evenly.

**Policies**

| Table | Read | Write |
|---|---|---|
| Company tables | Own company | Own company |
| `Question`, `Subject` | Own, plus the shared bank where switched on | Own |
| `Company` | Own row; with no company, all rows | Only through two database functions (create, set status) |
| `PilotRequest` | Ours | Anyone may add |

Three kinds of small database function run with higher rights and return only what is listed: the company id behind a certificate code or share token; counts per company; create or suspend a company. The last two can be called only from the `platform` connection.

### Our question bank
HR edits and switches off built-in questions today. A read-only shared bank would take that away, which FR-A8 and AC-A4 forbid. So **our questions stay exactly where they are and stay editable**. A clean copy goes into `platform` for other companies to share, and ours does not read it. Cost: about 7,000 duplicate rows. For customers, "times served" is not counted on shared questions, so those statistics are hidden.

## 4. API contracts

| Route | Change |
|---|---|
| `POST /api/auth/login` | Optional `company` (address). Missing means ours. Unknown, suspended and wrong password give the same 401 and do the same work |
| `GET /c/[slug]/login` | New. Unknown or suspended: "This sign-in page isn't available. Check the address with your company." |
| `/platform`, `/platform/companies/[id]` | New, Platform Owner only: create, suspend, restore, counts, request support |
| `/console/settings` | New section: approve or end support access; past access |
| Everything else | Same address, same answers |

Signing out returns to the address the person came from, kept in a cookie holding only the company's address.

## 5. Screens
- **Company sign-in:** today's screen with the company's name.
- **Companies:** list with name, address, status, people and tests. Add company shows the admin's one-time password once.
- **Support access:** a request card with who, why and how long, Approve and Decline. While active, a bar on every page says "Support is viewing, 42 min left" with End now.

All reuse existing components and have loading, empty, error and success states.

## 6. Security
- **Two database logins.** `axiom_app` serves the site: it does not own tables and cannot switch off the lock. The owner login is used only at startup for migrations and is removed from the environment before the site starts.
- **Startup check.** The site refuses to start if its login is a superuser, can bypass the lock, or owns a table, or if any table with a `companyId` has no policy. A new table without a lock cannot ship.
- **Support access** uses a read-only connection. Only page views and downloads are allowed; every form and action is refused before it runs, so nothing can be emailed or sent elsewhere. Each page opened is logged in the company's audit log. If the log cannot be written, the page does not open.
- **Company Admin** keeps today's `SUPER_ADMIN` role name in the database, shown as "Company Admin". `PLATFORM_OWNER` is new and opens no console page.
- **Secrets.** AI and email settings belong to a company. The AI key set on the server is used by our company only, so a customer never spends on it by accident.
- **Rate limits** stay shared, and unknown sign-in names are counted per company.
- **What the lock does not cover:** a bug that puts the wrong company in a session, or stolen server secrets. The first is covered by the AC-A1 tests and the security review.

## 7. Backward compatibility
- Same addresses, passwords, sessions, certificates and share links.
- The previous version keeps working on the new columns, so each release can be rolled back one step ([PLAN.md](PLAN.md)).
- **A trap in today's setup:** startup runs `prisma db push`. After columns are added, rolling back to that version stops at startup, because it wants to drop them. It refuses rather than deleting, but that version could not start. So migrations ship first, alone. Tested: a version that starts with migrations starts fine on a newer database.

## 8. Part B shape
Detailed in [DESIGN-PART-B.md](DESIGN-PART-B.md).

| Topic | Design |
|---|---|
| Job details | One row per change: employee, field, value, start date, reason, who. The value on any date is the latest row on or before it. **Future changes need no nightly job**; they become true when the date arrives in the company's time zone |
| Corrections | A new row that points to the one it replaces. The old row stays visible in history |
| Before the import | No row means "not known here" |
| Lists | A database function returns everyone as of a date, under the same lock. Tested against 10,000 employees before the pages are built |
| Reporting loops | Checked on every date where a manager changes. Manager changes in one company run one at a time |
| Access | One function, `employeeView(viewer, employee)`, decides records and fields; pages, search and exports all use it. Private details are a separate table |
| Import | The uploaded file is stored encrypted until columns are matched, then replaced by the matched columns only. Skipped columns such as salary or PAN are gone at that point |
| Import safety | Confirm is one transaction. Re-import matches on employee number. Uses `exceljs`, already installed |
| Export | Same columns as the template, so it can be read back. Cells that start like a formula are written as text |
| Employee sign-in | New role `EMPLOYEE`. Staff keep their role and gain "My record" once linked |

## 9. Alternatives rejected
- **Set the company on every query.** Works, but too slow at 3.7 ms a round trip.
- **Edit all 365 calls to add a company filter.** The largest change with the weakest guarantee.
- **A database per company.** See SPEC section 5.
- **Company links as two-column foreign keys.** They cannot point at the shared question bank.
- **Copy a shared question when HR edits it.** More moving parts than keeping our bank ours.
