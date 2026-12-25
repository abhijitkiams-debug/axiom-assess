# REVIEW: HRMS foundation

## Release 3: the lock (2026-12-25)
Three independent reviews: security, database and TypeScript. **No Critical or High findings.** Mediums and the practical Lows are fixed, each with a test seen failing first, except the purge test (the behaviour was already right).

| Finding | Outcome |
|---|---|
| A temporary table could shadow a real one inside the link check | Fixed: `app_check_link()` has a fixed search path |
| The app's database password was sent in readable form when set | Fixed: only a SCRAM verifier is sent |
| Views, materialized views and foreign tables could sidestep the lock | Fixed: startup refuses them |
| A connection that loses its company was not noticed at startup | Fixed: startup refuses it |
| Settings left on the app login could switch behaviour | Fixed: cleared at every start |
| Undo could wait 5 seconds per table | Fixed: one 5-second limit |
| An unsafe password failed after migrating | Fixed: checked before |
| One shared connection for sign-ins and test starts | Fixed: three |
| Certificate codes could be guessed quickly | Fixed: 60 tries a minute per address |
| `npm start` would run with the owner login | Fixed: refused |

**Left for release 4** (TASKS 24a), none reachable with one company: purge beyond five other companies, a busy page, a suspended company's public links, isolation tested in one direction.

**Accepted:** one install per Postgres server; `connection_limit` in the address is ignored; the migration can meet a deadlock under load, so it is released outside test hours.

## Release 5: records (2026-12-25)
Three independent reviews: database, security, TypeScript. Each fix marked "tested" had a failing test first.

| Finding | Severity | Outcome |
|---|---|---|
| A correction trusted the field name sent by the browser, so a location could be saved as something else, or emptied | High | Fixed: the field comes from the stored entry (tested) |
| Undoing or moving a joiner's first entries could leave them without a location, out of sight of that place's HR | Medium | Fixed: everyone keeps a legal entity, location and employment type from the day they join (tested) |
| Moving a team ignored later planned changes, and did not notice someone else's edit | Medium | Fixed: it follows the lines that lead to that manager and checks each person's version (tested) |
| Rehire, or taking back a leaving, could give two people one work email | Medium | Fixed (tested) |
| A changed last day left no trace of the old one (FR-B7) | Medium | Fixed: old and new in the audit log (tested) |
| After "someone else changed this", saving again failed for ever | Medium | Fixed: the page takes the latest version. Private details ask for a reload instead, so the other person's text is not overwritten |
| HR for one place could not choose a manager in another | Medium | Fixed: number and name only (BR-6, the directory exception) (tested) |
| History was protected by the site only | Medium | Fixed: the database refuses to rewrite it (tested) |
| Moving a large team was slow; opening one record computed everyone | Low | Fixed, measured at 10,000 people |
| A role change and an access grant at the same moment could leave the access behind | Low | Fixed: the user is held while saving |
| No error page in the console (FR-B15) | Low | Fixed: `src/app/console/error.tsx` |
| A wrong last day could not be fixed once passed; a planned return could be planned twice | Low | Fixed |

**Accepted:**
- Overlapping employment periods are prevented by the site, not the database. That needs an extension.
- "Already has this work email" or "this number" tells HR for one place that somebody elsewhere has it.
- Until accounts are linked in release 7, the site knows your own record by your work email matching your sign-in email. HR and Company Admins need that email on their record, or they could change it themselves.
- A planned return, or a joiner who never comes, cannot be removed. Move the date, or set the last day to the joining day.

## Release 6: moving in (2026-12-25)
Two independent reviews: security and TypeScript. Every fix had a failing test first, except the lost message, which was checked in the browser.

| Finding | Severity | Outcome |
|---|---|---|
| A small spreadsheet with huge drop-down rules or merged areas could use up the server's memory. The student and question uploads have the same flaw | High | Fixed in `sheets.ts`, so in every upload |
| Undoing an import could leave a manager loop, a manager who has left, a retired item or two people with one work email | High | Fixed: the same checks as any other change; otherwise undo is refused and says why |
| "Skip these rows" was ignored for a word the site already knew | High | Fixed |
| An enormous cell made date reading slow | Medium | Fixed: long cells are cut or not read as dates |
| In a file without headings, values such as a PAN could be kept as "headings" | Medium | Fixed: headings that look like values are not kept; a pay, bank or ID column cannot be matched to anything |
| HR could undo someone else's import of their own record | Medium | Fixed |
| A suspended company's uploads were not deleted after 7 days | Medium | Fixed |
| The names Na and Nil were read as empty | Medium | Fixed |
| Our own export was refused for someone who left and is coming back | Medium | Fixed |
| When a confirm was refused, its message could vanish | Medium | Fixed |
| Undoing a later import blocked undoing the one before | Medium | Fixed |
| HR who may see everyone could export everyone; FR-B24 says Company Admin | Medium | Fixed: Company Admin only |

**Found in the browser and fixed:** a word left without a choice silently made every row a problem; each step opened halfway down the page.

**Accepted:**
- What an import replaced is kept, encrypted, for as long as the import is listed. Undo needs it.
- "Contract" is never guessed: it can mean fixed term or contractor.

## Release 7: everyone (2026-12-25)
Two independent reviews: security and TypeScript. Everything below is fixed unless it says otherwise.

| Finding | Severity | Outcome |
|---|---|---|
| An employee given a staff role kept the password HR had handed out, so HR could have entered a new admin's account | High | Fixed: a new one-time password, shown to the Company Admin, and old sessions end |
| HR could shut a Company Admin out by recording a last day | High | Fixed for Company Admins, by hand, by import and by undo. Accepted for other staff: recording that a colleague has left is HR's job, and it is logged |
| A role change and a last day saved together could remove the last two admins | Medium | Fixed: they wait for each other |
| An HR user who only manages someone saw their history, reasons and leaving dates | Medium | Fixed: work details only |
| "New password" and linking a candidate had no confirmation, and could end a test in progress | Medium | Fixed: asks first |
| "Give a sign-in" on an old page replaced a password just handed out | Medium | Fixed |
| No error page under My record | Medium | Fixed |
| "Added." vanished after adding a group; editing said nothing | Medium | Fixed |
| A test of private details never reached the code it tested | Medium | Fixed, and date of birth is now tested too |
| An admin coming back on a later date counted as present | Low | Fixed |
| A second batch of sign-ins replaced the first password file | Low | Fixed: each can be downloaded again until the page is left |
| A one-time password stayed on screen after Stop | Low | Fixed |
| Groups counted all at once could use up database connections | Low | Fixed: one at a time |
| Managers see "On notice" for their reports | Medium | Kept: status is a work detail (FR-B2, FR-B9). The dates and the reason stay with HR |
| HR limited to one location can reset a manager's password there, sign in as them, and see that manager's reports elsewhere | Low | Accepted: work details only, and every reset is logged |

## Release 2: columns (2026-12-24)
Independent database review of the migration, undo, startup and numbers scripts, and their tests. No data loss or row rewrite found.

| # | Finding | Severity | Outcome |
|---|---|---|---|
| 1 | A start killed mid-migration leaves a mark; release 1 cannot start until it is cleared | Medium | The next start of release 2 clears it (tested). Release 1 cannot be changed, so the manual step is in DEPLOYMENT section 4 |
| 2 | Killed after the change was saved but before Prisma recorded it: every start would apply it again and fail | Medium | Fixed. The migration records itself in its own transaction; a test requires this of every later migration |
| 3 | The 5-second limit applied to each table, so waits could add up | Low to medium | Fixed. All locks are taken in one statement with one 5-second limit |
| 4 | `numbers.sql` missed the variant sequence | Low | Fixed |
| 5 | Undo checks for other companies in `Company` only, not in each record | Low | Accepted. Nothing in release 2 can write another company |
| 6 | The tests' copy of release 1 would have picked up later migrations | Low | Fixed |
| 7 | Could one instance clear another's running migration? | Question | No. Clearing waits for Prisma's own lock (checked) |

**For release 3:** Prisma fills `@default("home")` itself, so it would override a default that follows the connection. Change these fields to `dbgenerated(...)` in release 3.
