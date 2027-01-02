# Engineering learnings

Lessons learned the hard way, so they aren't learned twice.

| Date | Context | Learning | Applies to |
|---|---|---|---|
| 2026-12-04 | Throwaway Docker stacks | This repo's directory is named iq-platform, the same as the live compose project: always pass `-p <name>`, and use `ports: !override` in an override file to avoid port 3100 | Docker verification |
| 2026-12-04 | Prisma filters | `NOT` skips rows where the column is null; count "lost" rows as all minus kept, or match null explicitly | Prisma queries on nullable columns |
| 2026-12-04 | Prisma filters | `equals` with `mode: "insensitive"` is an unescaped `ILIKE` on Postgres, so `_` and `%` are wildcards | Case-insensitive matching |
| 2026-12-04 | Next.js pages | `searchParams` values can be `string[]` (repeated params); a raw array in a Prisma where throws a 500. Normalise once in the shared parser | Any filter from the URL |
| 2026-12-04 | Case handling | If options are merged without case, every matcher (query, JS check, counts, upload) must compare without case too, or users silently lose access | Branch/batch and similar free-text groups |
| 2026-12-04 | Railway | The healthcheck must use a public path (`/login`): `/api/ping` failed with 401 because the middleware blocks `/api/*` without a session | .railway/railway.ts |
| 2026-12-04 | Server actions | Re-derive college scope from the session for College Admins; never trust a posted `collegeId`/`colleges`, and scope reads, counts and deletes to own rows | Role-scoped actions |
| 2026-12-25 | Load tests on one Mac | Two identical runs differed by up to 11 times, so they cannot prove "at most 10% slower". Send the same request to both versions, alternating, and compare medians | Any before/after speed check |
| 2026-12-25 | `next build` and `tsc` | Do not run them at the same time: the build deletes `.next/types` while tsc reads it, giving false "not found" errors | Local checks |
| 2026-12-25 | Railway | Saving a variable in the dashboard built and deployed the latest commit on GitHub `main`, not the running version. Pushes alone have not deployed | Changing variables, any unreleased commit on main |
| 2026-12-25 | Next.js server to client props | `Object.groupBy` returns an object without a prototype, and passing it to a client component breaks the page. Spread it into a plain object | Any server page with client parts |
| 2026-12-25 | Next.js streamed pages | A part that fails after the page has started still answers 200. Page tests must look for the error marker (`"digest"`), not only the status | Page tests |
| 2026-12-25 | Speed tests in a busy suite | Other work only ever adds time. Assert on the fastest of several runs and print the slowest | Any timed test |
| 2026-12-26 | Untrusted PDFs and images | A worker's heap limit doesn't count unpacked buffers, so a small file can still take gigabytes. Watch the process's total memory too, and pass on only the parts of an image you need | Any upload that is parsed |
| 2026-12-27 | Releases with a migration | The old release still serves for a minute after the new tables exist, and writes rows without what the new one expects. A one-time backfill is not enough: repair in the hourly job too | Any table that must have a row per existing record |
| 2026-12-27 | Prisma `mode: "insensitive"` | `equals` becomes ILIKE, so `%` and `_` in what someone typed are wildcards. Escape them | Every case-insensitive lookup |
| 2026-12-28 | Row-level security and `COALESCE` | With a policy on the table, Postgres won't use an index for `id = COALESCE(...)`: it doesn't trust the expression. It read the whole table once per row. `CASE` is trusted | Every raw query over a locked table |
| 2026-12-28 | `docker buildx prune --filter id=...` | Meant for one entry, the first call cleared 14 GB of unused build cache, other projects' too. Images, containers and volumes were untouched. Don't prune on a shared computer without asking | Freeing disk space |
| 2026-12-28 | Rehearsing a release | Two folders with the real builds and `scripts/docker-entrypoint.sh` in `sandbox-exec` need no image and little disk. Check which folder answers on the port: a server that didn't stop looks like success | Rehearsals |
| 2026-12-28 | Dates people type | A sum that goes year by year until a date is only as fast as the date is near. Limit how far ahead, on every way in: form, page and download | Forecasts, calendars, reports |
| 2026-12-28 | Long runs on a laptop | On battery the Mac slept in the middle of a test run and stretched a minute to half an hour. `caffeinate -i <command>` keeps it awake for that command | Test suites, builds, rehearsals |
| 2026-12-29 | `CHECK (x IN (...) AND ...)` | With `x` empty the test is unknown, and an unknown CHECK passes. Start with `x IS NOT NULL AND` | Every CHECK on a column that may be empty |
| 2026-12-29 | Records tied to a job someone holds | They can be rehired. Ask of every write: is this still their newest period? | Exits, probations, leave, attendance |
| 2026-12-29 | Matching a sign-in by email | HR types the work email, so a match proves nothing about whose account it is | Anything that finds an account by address |
| 2026-12-29 | `navigator.geolocation` time limits | The browser's own limit doesn't run while its permission question is open. Race it against a timer of your own | Anything that waits for a permission |
| 2026-12-29 | Days worked out from settings each time | Every setting they read can rewrite the past: shifts, rules, their order, groups. Ask of each: what if it changes tomorrow? | Attendance, rosters, leave |
| 2026-12-29 | Repeatable read and "only one at a time" | A lock taken inside doesn't refresh what was read. Write to a shared row first: the second one fails cleanly | Closing months, year end |
| 2026-12-29 | Requests that several people pass along | What was true when it was asked may not be when it is approved: they left, moved, took leave, got a holiday. Ask everything again at each step | Swaps, approvals, offers |
| 2026-12-29 | An approval of a number | Keep the number that was seen. When the real one grows, the rest hasn't been approved | Overtime, claims, corrections |
| 2026-12-29 | `beforeunload` in Next.js | Links inside the app don't unload the page, so it doesn't fire. Catch the click as well | Any page with unsaved changes |
| 2026-12-29 | "Since when is this theirs?" was answered with one date of the last change | One date can't tell those a change brings in from those who were there already. Keep what held before, with the day it ended | Company policies, groups, departments |
| 2026-12-29 | 1,000 people accepting with their password in 45 seconds filled every processor | A password check costs 54 ms of processor time on purpose. Count such checks a second when many people are asked to do something at once | Accepting, signing, signing in |
| 2026-12-29 | Hiding a line from someone | The numbers of the others, a limit it counts towards, or an error can still tell them it is there. Count everything as that person sees it | Notes, private records, anything left out of a page |
| 2026-12-29 | `overflow-x-auto` inside a grid | A grid item grows with its content, so the box never has anything to scroll. The item needs `min-w-0`. A test on the source passed while the page still scrolled; the browser showed it | Any wide table in a grid or flex layout |
| 2026-12-31 | A query of 5 ms took half a second | Postgres compiles a query it thinks is dear; small company tables with row rules look dearer than they are. `EXPLAIN ANALYZE` shows it under JIT. The app's connections turn it off | Any slow small query |
| 2026-12-31 | "Silent for one working day" never came true | The tests used times days away; in life the first free time is tomorrow, and each new time started the wait afresh. Test a deadline together with the other clock that can run out first | Reminders, deadlines, anything proposed anew |
| 2026-12-31 | "Must change password" was taken to mean "nobody has used the first one" | Whoever saw the first password can sign in and choose the next. Remember who was shown it, not whether it was changed | First passwords, invitations, links |
| 2026-12-31 | A check before the lock, never asked again after it | Between the two someone else can change whose it is. Ask again once the row is held | Anything assigned to a person |
| 2026-12-31 | Hidden text (`sr-only`) inside a scrolling list made the page a screen taller | It is positioned against the page unless the list is `relative` | Every box with its own scrolling |
| 2026-12-31 | A list of 500 people took over a minute with 50,000 in the table | A check at the end of the query ("has a paper or a log line") was read again for everybody. Start from the few rows that matter and join outward. Each part alone looked fast: time the whole query, on real numbers | Lists of what waits, anything that starts from everyone |
| 2026-12-31 | Ten of 56 rules had no test that noticed when they were taken out | The tests passed all the same. Break each rule once on a copy before calling the tests done | Every release |
| 2027-01-02 | "A role gives no approval" was kept on every approve button, and could still be got round in four ways | Recording something already agreed, a new password for somebody, or becoming somebody's manager all end in the same place. For every thing a role must not do, list what else has that effect | Roles, approvals, anything refused to some |
| 2027-01-02 | Tests "failed without the guard" because the copy they ran in lacked a file | A failing test proves a guard only when it fails for that reason. Read the message, not the count | Breaking a rule on a copy |
| 2027-01-02 | A record of who may open what changed from run to run | The test asked a public page over 60 times a minute from one address and met its limit. Give each ask its own address | Tests that ask the same page as many people |
