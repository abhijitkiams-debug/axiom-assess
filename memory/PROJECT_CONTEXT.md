# Project context

Current implementation status and active work. Updated at the end of every
piece of work. Last updated: 2026-12-29

## What this is
Axiom Assess (iq-platform): a proctored IQ and aptitude assessment platform extended for campus hiring. A platform team (Super Admin, HR) builds and assigns tests to college students, colleges' placement cells (College Admins) see their own students, and interviewers and hiring managers review results, profiles and resumes and leave internal notes.

## Status
- Phase 1 (assessment operations): done. Student bulk upload and credentials, subjects, mixed assessments, AI and SMTP settings.
- Phase 2 (people): Tasks 1-10 built. HR/Interviewer/Viewer roles, assessment teams, candidate profile with resume upload and AI pre-fill, console candidate page, staff comments, seed and docs. `npm test` (186 pass), typecheck, lint and build pass; walked on a fresh Docker stack (see specs/features/people/TESTS.md). Final whole-branch review done and its fixes applied (REVIEW.md). AC-005 signed off by the user on unit tests (no AI key). SPEC Status: Done. Committed 9a59b50 (not pushed).

## Active work
| Item | Status | Spec |
|---|---|---|
| HRMS foundation, Part A (keep companies apart), four releases | Release 1 (migrations) live 2026-12-24, commit 69c6115. Release 2 (companyId columns) live 2026-12-24, commit 4bbafec. Release 3 (the lock) live 2026-12-25, commit 1967d29. Employees: release 5 (records) live 2026-12-25, commit 0ee236e. Release 6 (moving in) live 2026-12-25, commit 4cafba5; the owner still has to move their own data in. Release 4 waits for a customer. Each needs the owner's OK before going live Release 7 (everyone) live 2026-12-25, commit e088587. | specs/features/hrms-foundation/ |
| Offer and join, two releases (8 offers, 9 joining) | Release 8 (offers) live 2026-12-27, commit 1f0d1a0. Release 9 (joining) live 2026-12-28, commit be1f075. Signing is in Axiom now; Aadhaar later, own spec | specs/features/offer-and-join/ |
| Time and exit, four releases (12 leave, 13 probation and exit, 14 attendance, 15 rosters) | Release 12 live 2026-12-28, commit b74ee64. Release 13 live 2026-12-29, commit d21cfc7. Release 14 (attendance) live 2026-12-29, commit e88c6dc. Release 15 (rosters) live 2026-12-29, commit 1d49bed. Next: task 31, one full month beside the old sheet | specs/features/time-and-exit/ |
| People (phase 2) | Done (committed 9a59b50, not pushed) | specs/features/people/ |
| Production deploy (SEED_DEMO=0 bootstrap admin, prod compose + Caddy HTTPS; plan in docs/DEPLOYMENT.md) | Built, committed dc1ca7f; Done (signed off 2026-12-04); all ACs pass incl. throwaway DB seed run and browser sign-in | specs/features/production-deploy/ |
| Proctoring gates (noise escalation, warning banner, face-detection rule, tab-switch limit) | Built, committed dc1ca7f; Done (signed off 2026-12-04); all ACs pass (LOOK_AWAY unit-only); F-1 fixed (FACE_DETECTION_UNAVAILABLE once per attempt) | specs/features/proctoring-gates/ |
| Group results (assign, filter, rank and export by college, branch and batch) | Built and reviewed; Done 2026-12-04; 236 tests, typecheck, lint, build pass; 14 ACs walked on a throwaway stack; staged, not committed | specs/features/group-results/ |
| Phase 3 (openings, pipeline, interviews, decisions) | Done, live 2026-12-28 (releases 10 and 11) | specs/features/openings |

## Recent decisions
- 2026-12-03: Role and team access model (ADR-003) - HR takes day-to-day hiring off the Super Admin; team roles see only their assessments.
- 2026-12-03: Resumes stored in Postgres (`ResumeFile`), parsed with `unpdf`/`jszip` in a worker thread (ADR-004) - private, survives rebuilds, isolates hostile files.
- 2026-12-03: Staff demo users are seeded only with the rest of the demo data, never added to an existing database (they share the public demo password).
- 2026-12-04: Interviewers and Viewers see a candidate's phone but never their email (user decision).
- 2026-12-04: AC-005 (AI suggestions) accepted on unit tests without a hand check (user decision).
- 2026-12-04: Hosting: one Oracle Cloud Always Free ARM VM (India region, PAYG to avoid idle reclaim), DuckDNS + Caddy HTTPS, Brevo SMTP, nightly pg_dump to Object Storage (user decision: free resources, 50-300 concurrent).
- 2026-12-04: Proctoring gates: sustained noise escalates to Medium; no test starts without face detection; two tab-switch warnings, the third ends the test; the server owns the tab count (user decisions in the SPEC).
- 2026-12-04: Group results: rank and percentile are re-computed within the filtered group (college, batch, branch); unfiltered ranks are unchanged.
- 2026-12-04: HR manages colleges (create and edit; only Super Admin deactivates).
- 2026-12-04: One upload goes to one college (chosen in the dropdown, "+ Add college" last) and auto-adds new branches and batches to it; College Admins keep their own college.
- 2026-12-04: Branch and batch matching ignores case (first spelling kept).
- 2026-12-04: No student email yet; the next feature is an HR "Notify students" button.
- 2026-12-30: Field hiring (owner): people are on-role or off-role (contractual, on an agency's payroll). Jatayu and Aastra are our own systems; automatic access is the goal but may be skipped if complex. Salary and tax belong to payroll; PAN, Aadhaar and optional police verification to joining. WhatsApp and email are the next phase.

## Next steps
0. User reviews and commits the staged group-results change; then build the HR "Notify students" button (SPEC first).
1. Go-live on Railway per docs/DEPLOYMENT.md section 8 (Oracle VM is the fallback); rebuild the local stack (`docker compose up -d --build`) to run the new code.
2. Decide on the known limits in REVIEW.md (redirect loop for deactivated sessions, demo-accounts list hidden in Docker, `collegeScope` sentinel, resume worker memory cap).
3. Hand-check AI suggestions once an AI key is configured.
4. Phase 3 (openings, pipeline, interviews, decisions) is done; the next HRMS part is `run-the-day` (releases 16 to 19): spec approved 2026-12-29, design and plan approved, release 16 (policies and letters) live 2026-12-29, commit b17cb66; release 17 (assets) live 2026-12-29, commit fa657c6; release 18 (helpdesk) live 2026-12-30, commit bb5daee; release 19 is `hr-home` (menu and dashboard), live 2026-12-30, commit f8f3b46; 20 is its organisation chart, live 2026-12-30, commit c746b60; 21 is `hiring-plan` Part A (people move by themselves), live 2026-12-30, commit 20cc9f9; 22 is its Part B (interviews both sides confirm), releases 21 and 22 live; then `field-hiring`; reports come behind these. `harassment-cases` is a draft spec that waits for a lawyer. Then payroll, then goals and reviews. Release 22 (interviews that arrange themselves) live 2026-12-31, commit f094cc3. Release 24 (`field-hiring`: mandates and people) live 2026-12-31, commit a0515b6; 25 (offers and the end) live the same day, commit 1a5a283; 26 (papers and the audit pack) live 2027-01-01, commit 0c1e0a3, switched off until the lawyer has answered, 23 waits for Google Calendar. Release 30 (`agent-chases`: Axiom writes the reminders, a person sends them) live and switched off 2027-01-01, commit c123053: the first of four steps to an HRMS without an HR team. Release 31 (`employee-timeline`, and field hiring without a switch) live 2027-01-02, commit fdccda5. Release 33 (`roles-and-users`: a Company Admin makes roles and adds users with a reach; ADR-016) live the same day, commit fb3637e. The owner also wants to create jobs and people by chat (2027-01-01, no spec yet).
5. Release 34 is `experienced-candidates` (people with experience, with or without a job): live 2027-01-02, commit b909646. 35 is `apply-page` (anyone applies, or leaves a profile): live 2027-01-02, commit 5abcde0. 36 is `employee-profile` (one page for each employee, their own About, PAN and Aadhaar papers): live 2027-01-02, commit d74b5c2, its papers switched off, then `easy-to-use` (37 and 38; design approved 2027-01-02, 37 built 2027-01-03, waits for the owner's OK to release).
