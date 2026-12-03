# REVIEW

Feature: people (phase 2). Per-task reviews for Tasks 1-9 are in the SDD ledger. The whole-branch review (repo code-reviewer, ecc:typescript-reviewer, ecc:security-reviewer) has run; verdict: Ready with fixes. The fix wave is applied.

## Code Review Findings
| Severity | File and location | Problem | Why it matters | Recommended fix | Resolved |
|---|---|---|---|---|---|
| Must-fix | src/app/console/people-actions.ts (all positional actions) | Arguments are typed `string`/`boolean` but a client can send any serialisable value. `removeTeamMember({not:""},{not:""})` becomes a valid Prisma `deleteMany` filter that wipes every team membership; `editComment(id, 123)` throws a 500 | Authorisation-adjacent integrity hole reachable by any HR user | `isId` guard (`src/lib/access.ts`) and type checks before any query; generic error, no audit | Yes (1). Test: tests/unit/access.test.ts |
| Should-fix | people-actions.ts, assessments/[id]/page.tsx and other touched files | Raw role-string compares and hard-coded role lists | ADR-003: role checks go through access.ts | `isTeamRole`, `TEAM_ROLES`, `HIRING_ROLES`, `CONSOLE_ROLES` | Yes (2) |
| Should-fix | src/lib/comments-server.ts | Team roles could see the assessment title of a comment's attempt outside their team | Leaks non-team assessment titles | `attemptLabel` is null outside the viewer's team assessments; callers pass `teamAssessmentIds` | Yes (3) |
| Should-fix | people-actions.ts `changeStaffRole` | Moving a user out of a team role left their AssessmentMember rows | Stale memberships break the "userId is a team-role user" rule and would return if the role is restored | Delete the rows in the same transaction; audit the count | Yes (4) |

### Found during the Task 10 Docker walk
| Severity | File and location | Problem | Why it matters | Recommended fix | Resolved |
|---|---|---|---|---|---|
| Low | src/app/api/export/assessment/[id]/route.ts | Returned 403 "Forbidden" to Interviewer and Viewer | Spec §10 and AC-003 require 404 for unauthorised routes | Return 404 "Not found" | Yes (Task 10; verified on a rebuilt container) |
| Low | src/lib/auth.ts `requireRole`, src/middleware.ts | A valid JWT for a deactivated or deleted user loops /console -> /login -> /console (ERR_TOO_MANY_REDIRECTS). Pre-existing since phase 1 | A deactivated staff user (BR-003) sees a browser error instead of the sign-in page; access is still denied | When `getSession` finds no active user, clear the cookie (e.g. redirect through logout) | No |
| Low | src/app/login/page.tsx | The login page is statically prerendered, so `SHOW_DEMO_ACCOUNTS=1` in docker-compose is read at build time (unset) and the demo-accounts list never shows in the Docker image. Pre-existing | The new HR/Interviewer/Viewer demo buttons are invisible in Docker; they show under `npm run dev` | `export const dynamic = "force-dynamic"` on the login page, or pass the flag at build time | No |
| Info | src/app/console/admins (Add user form) | Name, Email, Role and College inputs have visible labels that are not associated with the inputs (unnamed textboxes in the accessibility tree) | Screen readers announce unlabelled fields | Add `htmlFor`/`id` pairs | No |
| Info | src/app/console/assessments/page.tsx | Team roles see the subtitle "Create, schedule and assign assessments" and "N assignment(s)" on their read-only list | Copy suggests actions they can't take | Role-specific subtitle | No |

## Known limits (deferred)
Carried from per-task reviews; accepted for phase 2, not fixed in Task 10.
- T7 M-1: resume worker memory is not fully bounded (the transferred ArrayBuffer is outside the 256 MB heap cap) and there is no global worker concurrency cap.
- T7 M-4: worst-case about 140 s synchronous upload when the AI provider is slow (worker 20 s + AI 60 s with one retry).
- T7 M-2, M-5, M-6; a throw from `new Worker()` is not logged.
- T8: a redundant membership query. The user decided team roles keep seeing phone, and that they must not see candidate email (fixed 2026-12-04 on the attempts/[id] subtitle and the results tab).
- T9: the comment paging cursor is createdAt-only; `commentText` is untested; the Edit button stays visible after the 15-minute window until reload (the server refuses the save; verified).
- An unknown or forbidden assessment tab renders an empty body for console roles (cosmetic). For team roles every tab renders the read-only summary.
- Reactivating a College Admin whose college is inactive is not checked.
- npm audit: 13 vulnerabilities (3 moderate, 9 high, 1 critical) in next, zod, prisma/@prisma/config (effect, deepmerge-ts), eslint-config-next (glob, minimatch), postcss, exceljs (uuid). Identical for the pre-feature lockfile, so none come from this feature; `unpdf` has none. Fixes need breaking upgrades.
- AC-005 (AI suggestions with AI on) not walked by hand (no AI key); the user signed off on the unit tests, 2026-12-04.
- Final review, not done in this wave: `collegeScope` returns undefined (unscoped) for team roles, so pages rely on returning early (a defence-in-depth sentinel is a follow-up); accessibility gaps listed above (Users-page labels without htmlFor/id, "Create, schedule and assign" subtitle for teams, the upload note's `role=status` timing); the redirect loop and static `/login` (pre-existing, also in memory/KNOWN_ISSUES.md).

## Final Review
Verdict: Ready with fixes (fixes applied).
- Requirements satisfied? Yes; one must-fix (action argument checks) and three should-fix items (role constants, comment attempt labels, leftover team memberships) were fixed in this wave.
- Existing features preserved? Yes; the role-constant changes keep behaviour identical.
- Security reviewed? Yes (repo code-reviewer, typescript and security reviewers). The argument-injection hole is closed. Email is now hidden from team roles everywhere (user decision, 2026-12-04). Open: `collegeScope` unscoped for team roles (pages return early).
- Performance acceptable? Yes; one extra `teamAssessmentIds` query for team roles on the candidate and attempt pages.
- Documentation updated? Yes: ADR-003 note, DESIGN §1, DATA_MODEL, CHANGELOG, KNOWN_ISSUES.
- Known issues disclosed? Yes, see Known limits (deferred) and memory/KNOWN_ISSUES.md.

## Report
<!-- To be completed at closure. -->
