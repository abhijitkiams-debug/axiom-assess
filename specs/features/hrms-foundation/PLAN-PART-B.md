# PLAN: Part B, Employees

Status: Approved by the owner, 2026-12-25. Design: [DESIGN-PART-B.md](DESIGN-PART-B.md). Tasks: [TASKS.md](TASKS.md), releases 5 to 7.

**Order changed by the owner, 2026-12-25:** Employees comes before release 4 (second company). Release 4 waits until there is a customer for it. Release 3, the lock, still goes live first.

## Approach
**Three releases. No real employee data until the second.**

| Release | What changes | Who notices | Way back |
|---|---|---|---|
| **5. Records** | Structure, employee records, dated changes, history, private details, who may see them | Company Admin and HR given access | Redeploy release 3. The new tables stay, unused |
| **6. Moving in** | Import, check sheet, undo, export | The same people | Redeploy release 5 |
| **7. Everyone** | Employee sign-in, My record, My team, Directory, groups | All staff | Redeploy release 6 **only until the first employee sign-in exists**. After that, fix forward: older versions do not know the new role |

After release 6 you move your own spreadsheet in and check the totals. Release 7 follows once they match.

## Rules for every task
- Tests first, and seen to fail.
- Every new table gets a company, a lock and link checks. The start-up check refuses to run without the lock.
- Every new page and action joins the two-company test, which fails if one is missing.
- One place decides access: `src/lib/people/access.ts`.
- No new packages. No email. Nothing outside FR-B1 to FR-B24.
- Made-up people only, in tests and screenshots.

## Most likely to go wrong for a real person
Each has a test in the task named.

| Case | What should happen | Task |
|---|---|---|
| HR in one location filters or counts, and the total hints at people elsewhere | Counts cover only what they may see | 30 |
| A change is saved near midnight, or the server is in another time zone | The company's own date decides | 29 |
| A correction is itself corrected | The last one wins; all three stay in history | 29 |
| Two rows in the file are the same person with different numbers | Both flagged; nothing merged on its own | 36 |
| A manager leaves on the day their replacement starts | No day without a manager, no loop | 31 |

## Approvals needed
Approving this plan covers building and rehearsing on this Mac. I ask again before each live release, and before your real employee data goes anywhere.

## What only you can do
1. Decide which HR users may see employees, and which entities or locations.
2. Send the column headings of your spreadsheet, without the data.
3. Move your own data in after release 6, and mark the check sheet.
4. For each HRMS we claim to support, get one real export's headings (AC-B10).

## Risks

| Risk | Answer |
|---|---|
| Personal data of up to 1,000 people arrives | Access off by default, private details apart and logged, security review before each release |
| Slow lists at scale | The "as of" function is measured with 10,000 people before any page is built |
| It grows into a full HR suite | Leave, attendance, documents, salary and approvals stay out. Each has its own spec |
| Test-day speed suffers | The load test runs again before release 5 |
