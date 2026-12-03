# TESTS

Feature: people (phase 2). Verified 2026-12-03 (Task 10).

By-hand checks ran on a fresh Docker stack: `docker compose -p iqp2verify up --build -d` (own new `pgdata` volume, seeded from empty; the image was rebuilt once more after the export fix), driven with the Playwright MCP browser (UI clicks plus same-session HTTP requests for status codes) and `psql` against the throwaway DB. Seeded users: admin@axiom.test, hr@axiom.test, interviewer@axiom.test, viewer@axiom.test, admin@nit.test, admin@wcas.test, student@nit.test, student@wcas.test. "A" = National Reasoning Aptitude Test — Winter 2026 (seeded Interviewer team); "P" = Orientation Reasoning Benchmark — Autumn 2026 (60 seeded attempts); "B" = Quick Cognitive Screener.

## Acceptance Criteria Coverage
| AC | Test(s) | Level | Result |
|---|---|---|---|
| AC-001 | tests/unit/access.test.ts (role groups, `staffChangeAllowed`). Browser: Super Admin created HR, Interviewer and Viewer users on Users (temporary password shown; new HR sign-in redirects to /account/password). HR: /console/settings, /colleges, /admins -> 404, and those links are hidden in the nav; subjects, questions (list, detail, new, AI), assessments (list, new, detail), results, analytics, violations, monitor, candidates, export -> 200. HR removed an assignment from A and added and removed team members in the UI. | unit + e2e (manual) | pass |
| AC-002 | Super Admin: the same 17 console pages and the export -> 200 (settings, colleges, users included). Candidate /me, /me/profile, /me/results/[id] -> 200. College Admin candidate and attempt pages -> 200 for own college. Phase 1 unit tests (185 total) pass. Full phase 1 journeys (import, send, take a test) were not re-walked. | unit + e2e (manual, partial) | pass (partial: page access only) |
| AC-003 | tests/unit/access.test.ts (`candidateView`, `matchesAssignment`). Browser as Interviewer on team A only: /console/assessments/A 200 (read-only view, no buttons); B and P -> 404; candidate on A 200; RVU student (A's RVU assignment removed, so B/P only) -> 404; attempt on P -> 404; /console/questions, /questions/[id], /questions/new, /subjects, /assessments/new, /settings, /colleges, /admins, /analytics, /violations, /monitor, /results, /candidates list -> 404; export of A -> 403 before the fix, 404 after (rebuilt image). Viewer on no team: assessments list empty, every assessment, candidate and attempt -> 404. | unit + e2e (manual) | pass (after fix P2-1) |
| AC-004 | Interviewer added to P: P, its attempt and an RVU candidate (P only) -> 200. HR removed the Interviewer in a second browser context; the same Interviewer session's next requests -> 404, 404, 404. Re-added -> 200 again. | e2e (manual) | pass |
| AC-005 | tests/unit/suggest-profile.test.ts (12: delimiters, injection, validation, caps). | unit | PASS (unit). Not walked by hand (no AI key); the user signed off on the unit tests, 2026-12-04 |
| AC-006 | Browser as student@nit.test (AI off): uploaded a text PDF and a DOCX; both stored with the note "AI suggestions are off; fill in your profile below." Filled phone, summary, a link, one education entry and two skills by hand; "Profile saved."; values present after reload and on the console candidate page. | e2e (manual) | pass |
| AC-007 | tests/unit/resume.test.ts (sniffing, zip limits, zip bomb, oversized XML), resume-extract.test.ts (worker). Browser: text file named fake.pdf -> "Upload a PDF or Word (.docx) file." (nothing stored); 5 MB + 10 B file -> UI blocks it ("The file is too large. The limit is 5 MB."), and the server API returns 400 with the same message; corrupt PDF (valid magic, broken body) -> stored with the AI-off note. Also: a 6th upload within 10 minutes -> 429. | unit + e2e (manual) | pass |
| AC-008 | GET /api/resume/[student@nit]: Super Admin 200, HR 200, Interviewer (team) 200 with `content-disposition: attachment`; Viewer (no team) 404; College Admin (own college) 404; other College Admin 404; other student 404. Owner 200 with `no-store`, `nosniff`, `content-security-policy: sandbox; default-src 'none'`; downloaded bytes are the last uploaded DOCX. | e2e (manual) | pass |
| AC-009 | tests/unit/comments.test.ts (edit window, delete rules). Browser: Interviewer added an untagged comment and one tagged to the P attempt, and edited the first ("(edited)" shown). Tagged comment backdated 16 min in the throwaway DB; the still-open Edit form's Save -> "This comment can no longer be edited."; after reload no Edit/Delete on it. HR deleted the Interviewer's (old, tagged) comment from the candidate page; afterwards only the edited comment remained there and the attempt page showed "No comments yet". The Interviewer then added a comment from the attempt page; HR saw it on the attempt page and on the candidate page (with the edited one), each with a Delete button. No comment text on: candidate /me, /me/profile, /me/results/[id]; College Admin candidate and attempt pages; export CSV (Super Admin, HR, College Admin). | unit + e2e (manual) | pass |
| AC-010 | `AuditLog` in the throwaway DB: staff.create (x3), unassign, team.add, team.remove, resume.upload (x3), resume.download (x4), profile.save `{}`, comment.add (x3), comment.edit, comment.delete (queried before the deactivation check). Meta holds ids, role, kind, size only; `meta ~ 'WALK-\|Walk test summary\|Demo Student Resume'` -> 0 rows. | e2e (DB) | pass |
| AC-011 | Commands below. Fresh compose seed log: "Staff demo accounts: hr@axiom.test, interviewer@axiom.test (team: National Reasoning Aptitude Test — Winter 2026), viewer@axiom.test"; DB rows confirmed. Seed re-run -> "Users already exist — skipping demo data" (no duplicates); `seed.ts --reset` -> rebuilt with the staff users (new FK tables do not block reset). | build + e2e | pass |

## Runtime checks carried from earlier tasks
| Check | Result |
|---|---|
| Team member opens an attempt on a non-team assessment -> 404 | pass (Interviewer on A, attempt on P -> 404) |
| Removal from a team applies on the next request | pass (AC-004) |
| Team-role attempt page with no events renders scores only | pass: student@nit attempt (0 events) and dhruv.gupta attempt (3 events) both show IQ, correct, integrity, timing, domain breakdown and comments only; no images, no event list, no question text |
| Unknown or forbidden assessment tab | For team roles every `?tab=` (settings, team, bogus) renders the same read-only summary; no empty body seen for team roles. Not re-checked for HR/Super Admin with a bogus tab (known cosmetic, REVIEW.md) |
| Reactivating a College Admin whose college is inactive | not checked (known gap, REVIEW.md) |
| Container Node version | `node --version` in the app container: v22.23.5 (>= 22.18 needed for type stripping) |
| Resume worker in the container | `node` in the container running src/lib/resume-worker.mjs: PDF -> `{"ok":true,"text":"Demo Student Resume Skills Python Java"}`; DOCX -> `{"ok":true,"text":"Demo Student Resume Skills TypeScript SQL"}`. `unpdf` loads from node_modules in the built image. No "[resume] extract worker" lines in the app logs during the walk (with AI off, uploads do not call the worker) |
| AC-009 comments flow | pass (see AC-009) |
| Candidate page views | HR: full (profile, resume, comments); Interviewer on the candidate's assessment: full; College Admin same college: profile fields and attempts, no resume link, no comments; College Admin other college: 404 |
| Deactivated staff user (BR-003) | Super Admin deactivated viewer@: fresh sign-in -> 401; existing session -> redirect loop /console <-> /login (finding P2-2, pre-existing). Reactivated afterwards |

## Verification Runs
Run in `iq-platform/` on the host (Node v26.13.0), after the Task 10 changes (seed, login list, export fix):

```
$ npm test
ℹ tests 185
ℹ suites 0
ℹ pass 185
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0

$ npm run typecheck
> tsc --noEmit
(no output, exit 0)

$ npm run lint
> next lint
✔ No ESLint warnings or errors

$ npm run build
 ✓ Compiled successfully
   Linting and checking validity of types ...
 ✓ Generating static pages (28/28)
(routes include /api/me/resume, /api/resume/[userId], /console/candidates/[id], /me/profile)

$ npm audit
13 vulnerabilities (3 moderate, 9 high, 1 critical)
(same 13 for the pre-feature lockfile at HEAD; none in unpdf)
```

Docker (throwaway project): `docker compose -p iqp2verify up --build -d` -> built and started; entrypoint applied the schema with `db push`, seeded 3,000 questions, demo data and the staff users, then "Ready". Torn down with `docker compose -p iqp2verify down -v` (removed only `iqp2verify_pgdata`).
