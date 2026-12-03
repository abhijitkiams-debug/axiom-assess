# Project context

Current implementation status and active work. Updated at the end of every
piece of work. Last updated: 2026-12-04

## What this is
Axiom Assess (iq-platform): a proctored IQ and aptitude assessment platform extended for campus hiring. A platform team (Super Admin, HR) builds and assigns tests to college students, colleges' placement cells (College Admins) see their own students, and interviewers and hiring managers review results, profiles and resumes and leave internal notes.

## Status
- Phase 1 (assessment operations): done. Student bulk upload and credentials, subjects, mixed assessments, AI and SMTP settings.
- Phase 2 (people): Tasks 1-10 built. HR/Interviewer/Viewer roles, assessment teams, candidate profile with resume upload and AI pre-fill, console candidate page, staff comments, seed and docs. `npm test` (186 pass), typecheck, lint and build pass; walked on a fresh Docker stack (see specs/features/people/TESTS.md). Final whole-branch review done and its fixes applied (REVIEW.md). AC-005 signed off by the user on unit tests (no AI key). SPEC Status: Done. Staged, not committed.

## Active work
| Item | Status | Spec |
|---|---|---|
| People (phase 2) | Done (staged, not committed) | specs/features/people/ |
| Phase 3 (openings, pipeline, interviews, decisions) | Not started | — |

## Recent decisions
- 2026-12-03: Role and team access model (ADR-003) - HR takes day-to-day hiring off the Super Admin; team roles see only their assessments.
- 2026-12-03: Resumes stored in Postgres (`ResumeFile`), parsed with `unpdf`/`jszip` in a worker thread (ADR-004) - private, survives rebuilds, isolates hostile files.
- 2026-12-03: Staff demo users are seeded only with the rest of the demo data, never added to an existing database (they share the public demo password).
- 2026-12-04: Interviewers and Viewers see a candidate's phone but never their email (user decision).
- 2026-12-04: AC-005 (AI suggestions) accepted on unit tests without a hand check (user decision).

## Next steps
1. Commit the staged phase 2 work when the user asks.
2. Decide on the known limits in REVIEW.md (redirect loop for deactivated sessions, demo-accounts list hidden in Docker, `collegeScope` sentinel, resume worker memory cap).
3. Hand-check AI suggestions once an AI key is configured.
4. Phase 3: openings, pipeline, interviews, decisions.
