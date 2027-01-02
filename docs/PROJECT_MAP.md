# Project map

Where things live, so work starts in the right module. Keep it short: one line
per module. Last updated: 2026-12-12

## Stack
- Language / framework: TypeScript, Next.js 14 (App Router, server actions), React 18, Tailwind
- Data store: PostgreSQL (18 live and in CI, 16 in local Docker) via Prisma 6 (migrations in `prisma/migrations`, applied at startup by `scripts/migrate.mjs`; ADR-006)
- Run locally: `docker compose up --build`, then http://localhost:3100 (dev: `npm run dev` with a local `DATABASE_URL`)
- Test command: `npm test` (node:test + tsx), `npm run typecheck`, `npm run lint`
- Build command: `npm run build`

## Modules
| Path | What it does | Entry point |
|---|---|---|
| `src/middleware.ts` | Coarse role gate for /console, /me, /account, /api; same-origin check for mutating API calls | `middleware` |
| `src/lib/session.ts`, `src/lib/auth.ts` | JWT session; `getSession` re-reads role and active from the DB; `requireRole`, `apiUser`, `audit`, `collegeScope` | `getSession` |
| `src/lib/modules.ts`, `src/lib/sight.ts`, `src/lib/roles` | Roles a company makes (ADR-016): the list of modules and what a level opens; whose records they reach, as conditions for queries; saving roles and users. `offers/reach.ts`, `openings/reach.ts`, `field/reach.ts` and `people/guard.ts` ask them for their part | `may`, `sightOf`, `saveUser` |
| `src/lib/access.ts`, `src/lib/access-server.ts` | Role groups and access rules (ADR-003): hiring/team roles, staff-change guards, candidate view, team membership checks | `candidateView`, `loadCandidateView` |
| `src/app/console/` | Staff console pages (assessments, questions, subjects, candidates, results, analytics, monitor, violations, settings, colleges, users, pilots) | `layout.tsx` |
| `src/app/page.tsx`, `src/app/pilot-actions.ts`, `src/lib/pilot.ts` | Public landing page, its 3-question demo (`TryIt`) and the free-pilot form (`PilotForm`) that saves a `PilotRequest` | `submitPilotRequest`, `parsePilot` |
| `src/app/console/actions.ts` | Phase 1 server actions (students, subjects, questions, assessments, settings, proctoring) | |
| `src/app/console/people-actions.ts` | Staff users, assessment teams, comments | |
| `src/app/console/interviews` | Interviewer's interview list and one interview's scorecard page (interview-scheduling) | `page.tsx`, `[bookingId]/page.tsx`, `../interview-actions.ts` |
| `src/app/account/calendar`, `src/app/api/google/oauth` | Connect / disconnect Google Calendar (per-user OAuth, ADR-005) | `page.tsx`, `start/route.ts`, `callback/route.ts` |
| `src/lib/interviews.ts`, `google-calendar.ts`, `calendar-server.ts` | Interview rules (pure), Google Calendar client over fetch, token access | |
| `src/lib/interview-times/` | Interviews that arrange themselves (hiring-plan): `free.ts` free times and whom to pick (pure), `hours.ts` an interviewer's hours, `times.ts` hold, answer, give back, `mine.ts` what a candidate sees and the private link | `src/lib/plan/run.ts` calls `arrange` every half minute |
| `src/lib/field/` | Field hiring (ADR-013): `reach.ts` whose mandates one sees, `stage.ts` where someone stands and whether that is late, `mandates.ts`, `people.ts`, `exceptions.ts`, `rules.ts` what someone still lacks, `lists.ts` HR's settings, `import.ts` from a sheet, `details.ts` words and choices (pure), `pay.ts` and `pay-parts.ts` the salary offered, sealed in two parts, `visits.ts` first visits, who backed out, replacing them, `figures.ts` the funnel and each number's list, `paper-list.ts` which papers from whom and since when, `papers.ts` the yes, the numbers, each paper, `identity.ts` what a PAN and an Aadhaar number look like (pure), `due.ts` what waits, is owed or expires, `packs.ts` the audit pack (ADR-014) | `within`, `staged`, `papersOf` |
| `src/lib/people/story.ts`, `documents.ts` | One person's timeline and documents, in two versions: HR's and their own (release 31). `src/components/Timeline.tsx`, `Documents.tsx`, `MyTimeline.tsx` show them | `src/lib/people/story.ts` |
| `src/lib/people/papers.ts`, `paper-list.ts`, `paper-checks.ts` | Papers asked of every employee (ADR-019, release 36): who may, agreeing, sending, answering, who owes what; the company's list, words and switch; the checks shared with `src/lib/field/papers.ts` | `papersOfStaff`, `whoOwes`, `staffPapers` |
| `src/lib/people/about.ts`, `glance.ts`, `look.ts`, `more-details.ts`, `profile-cleanup.ts` | About; leave, attendance and policies in a line; how full a profile is (pure); the further private details (pure); deletion on the day | `aboutOf`, `glanceOf`, `purgeStaffPapers` |
| `src/app/console/employees/papers` | Who owes a paper, and `setup` for what is asked (release 36). `src/components/EmployeePage.tsx`, `StaffPapers.tsx`, `AboutCard.tsx`, `AboutForm.tsx` make HR's page and the person's own | `page.tsx`, `../../../my/profile-actions.ts` |
| `src/lib/people/ours.ts` | Who is on our own payroll. Leave, attendance, rosters, probation, letters and our counts leave out whoever an agency employs | `src/lib/people/ours.ts` |
| `src/app/me/papers`, `src/app/console/mandates/papers`, `src/app/console/packs`, `src/app/api/papers`, `src/app/api/packs` | Handing in papers, what waits for HR, audit packs (release 26). `src/components/AskedPapers.tsx` shows them to each reader, `CoverPicture.tsx` covers an Aadhaar in the browser | `src/lib/field/papers.ts` |
| `src/lib/agent/` | The agent (ADR-015): `words.ts` the 15 kinds, from when, and every text; `who.ts` who must act and who tells them; `run.ts` the day's run, called each minute from `src/instrumentation.ts`; `list.ts` To send; `setup.ts` switches and who answers for it; `desk.ts` the Agent page; `reminders.ts` a person's own number, and the purge |
| `src/app/my/to-send`, `src/app/console/to-send`, `src/app/console/agent`, `src/app/api/reminders` | To send, the Agent page, and the way to WhatsApp (release 30). `src/components/ToSend.tsx` and `Reminders.tsx` are the cards |
| `src/app/console/mandates` | Mandates, their people, setup, import, exceptions, figures, backed out, for HR and recruiters (field-hiring releases 24 and 25) | `page.tsx`, `[id]/page.tsx`, `[id]/[person]/page.tsx`, `../mandate-actions.ts` |
| `src/app/console/employees`, `structure` | Employee list, record and its panels, structure lists (hrms-foundation release 5) | `[id]/page.tsx`, `[id]/Panel.tsx`, `../employee-actions.ts` |
| `src/app/console/employees/import` | Moving in: upload, match, preview, check sheet, undo (hrms-foundation release 6) | `page.tsx`, `../../import-actions.ts` |
| `src/lib/people/import*.ts`, `export.ts` | `import-read.ts` (columns and values), `import-plan.ts` (what would change; no database), `import.ts` (save, undo, clear away), `export.ts` | `previewImport`, `confirmImport` |
| `src/app/my` | My record, My team, Directory, for anyone with an employee record (hrms-foundation release 7) | `layout.tsx`, `actions.ts` |
| `src/app/console/groups`, `employees/sign-ins`, `employees/[id]/Cards.tsx` | Groups; sign-ins for many; sign-in and hiring on a record | `../employee-actions.ts` |
| `src/lib/people/signins.ts`, `groups.ts`, `hiring.ts`, `form.ts` | Giving, linking and stopping sign-ins; group rules; hiring evidence; reading form fields | `giveSignIns`, `membersOf`, `hiringOf` |
| `src/lib/people` | Employee rules: `changes.ts` (every write), `access.ts` (who sees whom), `record.ts` (history), `fields.ts` (names and dates), `guard.ts` | |
| `src/app/console/offers` | Offers list, one offer, a new one, letter templates (offer-and-join release 8) | `[id]/page.tsx`, `../offer-actions.ts` |
| `src/app/me/offer` | The candidate's offer: read, sign, decline | `page.tsx`, `actions.ts` |
| `src/app/console/joining`, `offers/[id]/Joining.tsx` | Who joins when and what is in the way; the lists everyone starts from; everything between accepting and the signed appointment letter (offer-and-join release 9) | `page.tsx`, `setup/page.tsx` |
| `src/app/c/[slug]` | Public pages, no sign-in: a company's jobs, one job with its form, an applicant's status (openings release 10) | `../api/apply/[slug]/[id]/route.ts`; `../api/apply/[slug]/route.ts` for a profile with no job (`c/[slug]/profile`, release 35) |
| `src/app/console/openings` | Jobs, applicants, one applicant, moving into round 1 | `[id]/page.tsx`, `../opening-actions.ts` |
| `src/app/console/candidates` | The list (All, Students, Experienced), `new` for one person, `upload` for a file, `waiting/[id]` for somebody with no job yet, `[id]` for a student (release 34) | `page.tsx`, `../candidate-actions.ts` |
| `src/lib/candidates` | `form.ts` what the application form asks and its one check, `settings.ts` HR's changes to it, `site.ts` a profile left without a job, `told.ts` keeping and reading it with expected salary, `profile.ts` the one shape of HR's profile page (`components/CandidateProfile.tsx`) (release 35); `facts.ts` years, company, title, city, notice (read and shown), `prospects.ts` people with no job yet (every write), `already.ts` who may be here already and who is told what, `list.ts` the list and who may add whom, `import.ts` a file of up to 500 | `addProspect`, `putInJob`, `listCandidates`, `confirmCandidates` |
| `src/lib/openings` | `openings.ts` (jobs and their states), `apply.ts` (the public side), `applicants.ts` (lists, stage), `deciding.ts` (move in, turn down, undo), `resume.ts` (who may open one), `cleanup.ts`, `referrals.ts` (links, who referred whom, and `notYours`, which every action that decides calls), `search.ts` (the public job search), `numbers.ts` (counts from the same rows as the list) | `apply`, `stageSql`, `moveIn`, `openResume` |
| `src/app/my/refer` | An employee's link for each open job, and the name and stage of those they referred (openings release 11) | `src/lib/openings/referrals.ts` |
| `src/app/my/tasks`, `src/components/MyJoining.tsx` | A manager's or colleague's tasks for joiners; what a joiner fills in, sends and signs | `joining-actions.ts` |
| `src/lib/offers/joining.ts`, `setup.ts` | Joining rules, Joined, appointment letter; the lists and their copies | `joined`, `joiningOf`, `startJoining` |
| `src/lib/offers` | Offer rules: `offers.ts` (every write), `access.ts` (who sees what), `terms.ts` (states, dates), `letter.ts` and `pdf.ts` (making, checking and signing a PDF, in `pdf-worker.mjs`), `files.ts` (encrypted files), `templates.ts` | `accept`, `findOffer`, `inPdfWorker` |
| `src/app/my/leave`, `approvals`, `calendar` | Own balances and requests; requests to answer; who is away (time-and-exit release 12) | `../leave-actions.ts` |
| `src/app/console/leave` | HR: waiting, all leave, balances, year end; one person; policies, patterns and holidays; opening balances | `[id]`, `setup`, `opening`, `../leave-actions.ts` |
| `src/lib/time` | `calendar.ts` (what kind of day it is, what a request costs; pure), `timeline.ts` (a person's pattern, holidays and policy on any date), `setup.ts` (every setup write) | `timelines`, `cost` |
| `src/lib/leave` | `balance.ts` (grants, balances, taking days; pure), `entries.ts` (hourly grants, corrections, year end), `requests.ts` (ask, answer, cancel, recount, team calendar), `views.ts` (pages and downloads), `opening.ts` (balances from a file), `files.ts`, `show.ts` (words) | `project`, `take`, `ask`, `answer` |
| `src/app/my/leaving` | Resign, withdraw; own last day, leave, wages date and letters (time-and-exit release 13) | `../exit-actions.ts` |
| `src/app/console/exits` | HR: who is leaving, probations due, who left, the numbers; one exit; lengths, notice and checklist | `[id]`, `setup`, `Numbers.tsx`, `../exit-actions.ts` |
| `src/lib/exit` | `dates.ts` (notice, probation end, wages due; pure), `probation.ts`, `exits.ts` (every write on an exit, the lists), `access.ts` (closing a sign-in), `letters.ts`, `numbers.ts` (counts from the same rows as the list), `setup.ts`, `words.ts` | `change`, `confirmExit`, `exitFor`, `moves` |
| `src/app/my/attendance`, `team` | Mark In and Out, today, the week, what is missing, corrections; a manager's people (time-and-exit release 14) | `../attendance-actions.ts`, `src/components/MarkButton.tsx`, `src/app/api/attendance/mark/route.ts` |
| `public/attendance-sw.js`, `attendance-offline.html` | Marking without signal: a page of its own, for `/my/attendance` only | `src/lib/attendance/queue.ts` keeps the same list |
| `src/app/my/roster`, `team` | Own published days and swaps; a manager's team week (time-and-exit release 15) | `../attendance-actions.ts`, `src/components/RosterView.tsx`, `RosterGrid.tsx` |
| `src/app/console/attendance` | HR: one day, what to settle, hours past the shift, months; one person; rosters; rules, shifts and sites; files from a device | `[id]`, `roster`, `setup`, `files`, `../attendance-actions.ts` |
| `src/app/my/documents` | A person's policies, letters and requests; reading and accepting one policy (run-the-day release 16) | `../document-actions.ts`, `src/components/AcceptPolicy.tsx`, `PolicyText.tsx` |
| `src/app/console/policies`, `letters` | HR: company policies, who accepted; letters asked for, one letter to several, looking up a number | `../policy-actions.ts`, `../letter-actions.ts`, `src/components/PolicyForm.tsx`, `ManyLetters.tsx` |
| `src/app/my/desk` | A desk's items: list, one item, each step (run-the-day release 17) | `../desk-actions.ts`, `src/components/Items.tsx`, `ItemFields.tsx`; what a person holds: `MyItems.tsx` |
| `src/app/console/assets`, `desks` | HR: every item, items from a file; desks, their people and kinds | `../asset-actions.ts`, `src/app/api/export/assets/route.ts` |
| `src/lib/desks` | `line.ts` (steps of an item; pure), `desks.ts` (`deskFor`: who may act for a desk), `assets.ts` (items, who holds what, exits), `asset-import.ts`; for questions `clock.ts` (when an answer is due; pure), `questions.ts` (`readable`: who reads one; everything else), `help-setup.ts` (kinds, the harassment contact) | |
| `src/app/my/help`, `my/desk/questions`, `console/desks/questions` | Ask a desk and read the answers; a desk's questions; those of all desks (run-the-day release 18) | `src/components/Questions.tsx`, `AskFields.tsx`, `SendForm.tsx`, `my/help-actions.ts`, `src/app/api/questions`, `question-files`, `export/questions` |
| `src/lib/pages.ts`, `lit.ts`, `icons.ts` | Every page once: where it stands, other names for it, who is offered it (ADR-020). Menu, Settings, New, tabs and search are this table, filtered. A new page isn't finished until it is here; `tests/unit/pages.test.ts` holds it to what opens. `lit.ts` is the part the browser needs; all pure (easy-to-use release 37) | `menuOf`, `mineOf`, `settingsFor`, `makeFor`, `findFor` |
| `src/lib/frame.ts`, `src/components/frame` | What the frame knows of who is signed in, asked once a page; the top bar, menu, phone bar and search | `frameFor`, `openerFor`, `inboxFor`; `Frame.tsx`, `Menu.tsx`, `Search.tsx`, `Go.tsx` |
| `src/lib/search.ts` | Records by name, number or email, by each list's own rule | `src/app/api/search` |
| `src/lib/inbox.ts` | Everything that waits for one person; the number in the menu is this list's length | `src/components/Inbox.tsx`, `InboxList.tsx`, `src/app/console/inbox`, `src/app/my/inbox` |
| `src/app/console/settings` | The list of settings, and a page for each that had no page of its own | `src/components/SettingsList.tsx`, `SettingsPage.tsx` |
| `src/lib/home` | The dashboard: `late.ts` (working days, pure), `limits.ts` (days per line), `lines.ts` (what waits, one entry per line; the count is the list's length), `figures.ts` (12 months, funnel), `book.ts` (the sheet) | `homeFor`, `rowsOf`, `figuresFor`, `funnel` |
| `src/lib/people/chart.ts`, `chart-view.ts`, `photo.ts`, `photo-clean.ts` | Who reports to whom on a day, departments, profiles, gaps, the sheet; which teams stand open (pure); photos and their cleaning (pure) (hr-home release 20) | `chartOn`, `gapsFor`, `headsOn`; `openedFrom`; `cleanJpeg` |
| `src/app/console/chart`, `src/app/my/chart` | The chart, a person, a department, gaps; the same for employees, today only | `src/components/OrgChart.tsx`, `Profile.tsx`, `Department.tsx`, `Face.tsx`, `PhotoForm.tsx`, `src/app/api/photos`, `export/chart` |
| `src/app/console/Dashboard.tsx`, `waiting/[line]`, `figures/[figure]`, `probation` | The dashboard's three parts, each loading by itself; the list behind each number; probations | `src/components/HomeRows.tsx`, `HomeFilters.tsx`, `TestOverview.tsx` (test figures, now on Analytics), `src/app/api/export/home` |
| `src/lib/policies` | `due.ts` (is it theirs, by when; pure), `policies.ts` (everything else). Whose it was on past days: `theirsSince` in `src/lib/time/timeline.ts` | |
| `src/lib/exit/letters.ts`, `requests.ts` | Every letter to an employee; letters asked for and several at once | |
| `src/lib/attendance` | `day.ts` (a day's state; pure), `days.ts` (everything about people's days in one read), `marks.ts`, `fixes.ts` (corrections, days in lieu), `sheet.ts` (closing a month, later changes), `device.ts` (files), `rosters.ts` (weeks and swaps), `overtime.ts`, `limits.ts` (warnings; pure), `setup.ts`, `views.ts` (who sees what), `queue.ts` (in the browser) | `dayState`, `daysOf`, `mark`, `monthView`, `closeMonth` |
| `src/app/console/candidates/[id]` | Candidate page: profile, resume, comments, attempts, by candidate view | `page.tsx` |
| `src/app/me/` | Candidate portal: assessments, test room, results, certificate, profile | `layout.tsx` |
| `src/app/api/` | Auth, attempt APIs, exports, templates, credentials download, resume upload (`me/resume`) and download (`resume/[userId]`) | route handlers |
| `src/lib/resume.ts`, `resume-extract.ts`, `resume-worker.mjs` | Resume sniffing and PDF/DOCX text extraction in a worker thread (ADR-004) | `extractTextIsolated` |
| `src/lib/profile.ts` | Candidate profile schema and normalisation | `ProfileInput` |
| `src/lib/comments.ts`, `comments-server.ts` | Comment edit/delete rules and loading | `canEditComment`, `loadComments` |
| `src/lib/ai.ts`, `ai-provider.ts` | AI provider adapters (ADR-002): question drafting, difficulty rating, profile suggestions | `suggestProfile` |
| `src/lib/engine/`, `src/lib/bank/` | Paper selection, scoring (IRT), generated question bank | |
| `src/lib/bank/dsa/` (build, medium, hard, lld), `scripts/verify-dsa-bank.ts` | 3,000 generated DSA + LLD questions and the Python check | |
| `src/lib/engine/dsa.ts`, `dsa-server.ts`, `src/lib/bank/dsa-lld-questions.ts`, `src/app/console/questions/dsa` | DSA + LLD: sections and scoring, variant assignment and paper, the 54 seeded questions, the admin variant view | |
| `src/lib/mail.ts`, `credentials.ts`, `students.ts`, `sheets.ts` | Student import, credentials, email delivery, spreadsheets | |
| `src/lib/groups.ts` | Pure college × branch × batch helpers: option merge, group expansion, filter parsing, Prisma filter, export file name | `expandGroups`, `parseGroupFilter`, `candidateWhere` |
| `src/lib/groups-server.ts` | Group options from the DB (college record ∪ students; filter choices from scored attempts) | `collegeGroups`, `groupOptions` |
| `src/components/CollegePicker.tsx` | Organisation select (single or multi) with "+ Add organisation" for Company Admin and HR | `CollegePicker` |
| `src/components/GroupPicker.tsx` | "Who takes this": colleges, branches, batches and the live group summary in the assessment form | `GroupPicker` |
| `prisma/` | Schema and demo seed | `schema.prisma`, `seed.ts` |
| `scripts/` | Container entrypoint, multi-process launcher, backfill, bank verification | `docker-entrypoint.sh`, `serve.mjs` |
| `scripts/loadtest/` | Synthetic load test: setup/cleanup inside the container, generator with target checks | `README.md` |
| `tests/unit/` | Unit tests for pure logic | `*.test.ts` |

## Data flow
Browser -> middleware (coarse gate) -> page / server action / route handler -> `getSession` + `access.ts` checks -> Prisma -> Postgres. Resume upload: route -> sniff -> store -> (AI on) worker extraction -> AI suggestions returned, never saved.

## Where to change what
| To change… | Look in |
|---|---|
| Who can see or do what | `src/lib/access.ts`, `src/lib/access-server.ts`, then the page or action's `requireRole` / `apiUser` |
| Staff users, teams, comments | `src/app/console/people-actions.ts`, `src/app/console/admins`, the Team tab in `src/app/console/assessments/[id]` |
| Candidate profile fields | `src/lib/profile.ts`, `src/components/ProfileForm.tsx`, `src/app/me/profile` |
| Resume limits and parsing | `src/lib/resume.ts`, `src/lib/resume-extract.ts`, `src/app/api/me/resume/route.ts` |
| Demo data | `prisma/seed.ts` |
| Schema | `prisma/schema.prisma` and docs/DATA_MODEL.md |
