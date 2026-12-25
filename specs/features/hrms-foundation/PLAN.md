# PLAN: Part A, companies, and moving the live data

Status: Approved by the owner, 2026-12-24. Design: [DESIGN.md](DESIGN.md). Tasks: [TASKS.md](TASKS.md).
Part B: [PLAN-PART-B.md](PLAN-PART-B.md). It comes before release 4, which waits for a customer (owner, 2026-12-25).

## Approach
**Four small releases, not one big one.** Each does one thing, runs on its own for a while, and has a way back. Only the third changes how the app reads data. Only the fourth allows a second company.

| Release | What changes | What users notice | Way back |
|---|---|---|---|
| **1. Migrations** | How schema changes are applied. No data or schema change | Nothing | Redeploy the previous version |
| **2. Columns** | Every record is marked as ours. The app does not use it yet | Nothing | Redeploy release 1. The columns can stay |
| **3. The lock** | The app reads as our company, through the limited login. Database lock on | "Super Admin" now reads "Company Admin" | Redeploy release 2. It uses the old login and works on the same data |
| **4. Second company** | Per-company sign-in, Platform Owner, support access. Old "unique everywhere" rules removed | A support section in Settings | Redeploy release 3 **only until a second company exists**. After that, fix forward |

The last cell is the one real point of no return. Release 2 knows nothing about companies, so once a second company has data, going back to it would expose that data. We do not add a second company until release 4 has run cleanly for a week.

## Moving the live data

**Before release 1**
1. You take a fresh backup of the live database and we restore it into a private local copy.
2. We compare the live schema with the code. Any difference is fixed first.
3. We rehearse all four releases on the copy: apply, check, undo, apply again.
4. The copy holds real student data. It stays on your machine, is used for nothing else, and is deleted once release 3 has run cleanly for a week (owner, 2026-12-25; was: after release 4).

**On each release day**
1. Check that no test is open or starts within three hours.
2. Fresh backup, and confirm it restores.
3. Record the numbers (below).
4. Deploy. Railway keeps the old version serving until the new one answers.
5. Compare the numbers. Sign in as each role on the rehearsal copy; on live, you sign in as admin and we check public pages and logs.
6. If a number differs or errors rise, go back.

**The numbers that must match**
- Row count of every table.
- Records not assigned to our company: zero.
- Scores, ranks and certificate codes for 50 fixed attempts.
- Every share link and 20 certificates still open.

New sign-ins and test answers add rows while we work, so counts are compared at the moment of migration, inside the same step.

**If a migration fails.** Each one runs as a single transaction and waits at most 5 seconds for a busy table, so it either completes or changes nothing. The old version keeps serving.

## Approvals needed
Approving this plan covers building and rehearsing on the local copy. I ask again before:
- each of the four live releases;
- creating the first outside company.

## What only you can do
1. Take the live backup, or tell me to do it.
2. Add one Railway variable, `APP_DB_PASSWORD`, a long random value, before release 3.
3. Name the person who will be Platform Owner, before release 4.
4. Choose release days with no test open.

## Risks

| Risk | Answer |
|---|---|
| A page slows down | Load test before release 3, same target as test day |
| A background job has no company | It stops with an error instead of reading everything. Each job is tested |
| Too many database connections | Fixed limits per company; counted during the load test |
| A student is mid-test during a deploy | Releases avoid test hours. Also tested: a test started on the old version finishes on the new one |
| Another feature ships in between | Schema changes to Axiom wait during releases 2 to 4, or follow the new rules |
| Live database differs from the code | Found in rehearsal; release 1 stops by itself if not |
