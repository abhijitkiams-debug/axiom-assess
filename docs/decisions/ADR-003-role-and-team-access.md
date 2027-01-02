# ADR-003: Staff roles plus per-assessment teams, checked by one access module

- Status: Replaced by ADR-016 (2027-01-02), except its rule on test teams
- Date: 2026-12-03

## Context
Phase 2 adds HR, Interviewer and Viewer. HR takes over hiring work from the Super Admin. Interviewers and Viewers may see only the assessments HR adds them to. About 22 console files compare `role === "SUPER_ADMIN"` directly.

## Options Considered
1. **A generic permission matrix** (a role → permission strings table, possibly editable in the UI): flexible, but more code and UI than three fixed roles need, and harder to review.
2. **Fixed roles plus a small `src/lib/access.ts`** (`isHiringAdmin`, `canSeeAssessment`, `canSeeCandidate`, …), with team membership in an `AssessmentMember` table: least new code, easy to unit-test, and it fits the existing `requireRole`/`collegeScope` pattern.
3. **Put teams on the College** instead of the assessment: doesn't match the spec, since teams are per assessment, and moves to openings in phase 3.

## Decision
Option 2. Hiring pages check `isHiringAdmin` (SUPER_ADMIN or HR). Platform pages stay `requireRole("SUPER_ADMIN")`. Team roles go through `canSeeAssessment`/`canSeeCandidate`. A signed-in user with the wrong role gets 404.

## Consequences
- Phase 3 adds openings: `canSeeCandidate` gains an opening-team branch, and `AssessmentMember` may be superseded by an opening membership.
- Role checks must go through `access.ts`. A new page that compares role strings directly is a review finding.
- Behaviour change: wrong-role pages return 404 instead of redirecting to the login page.

## Implementation note (2026-12-03)
The function names in the Options and Decision text were planning names. The shipped functions are: `isHiringAdmin` and `isTeamRole` (pure, `src/lib/access.ts`); `candidateView` (pure) with `loadCandidateView` (server, `src/lib/access-server.ts`) for candidate visibility; `isTeamMember` and `teamAssessmentIds` for assessment visibility. There are no `canSeeAssessment`, `canSeeCandidate`, `canDownloadResume` or `canComment`. Resume download and comments reuse `loadCandidateView`.
