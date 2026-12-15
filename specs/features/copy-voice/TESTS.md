# TESTS: copy-voice, phase 1 (candidate screens)

| Check | Result |
|---|---|
| `npm test` | PASS 237/237 (mail tests still assert login ID, password, link, test name, escaping) |
| `npx tsc --noEmit` | PASS |
| `npm run lint` | PASS (apostrophes in JSX use ’) |
| `npm run build` | PASS |
| AC-2 grep: "institution", "proctoring", "candidate", "assessment" in candidate-screen copy | Only code identifiers remain |
| Browser, throwaway `copycheck` stack on 127.0.0.1:3210 (removed after; live stack untouched) | Login (375px), home (375px), rules and consent (375px), results (1280px): copy reads right, no new overflow. Wrong-password API message checked. |

Not checked in a browser: system check, photo and test room (the headless browser has no camera, and every demo test needs one); covered by build, lint and typecheck only. The last three wording edits (mic rule, review rule, root page title) were made after the stack was built; they are covered by build and lint only.

Pre-existing, not changed: "Not open yet" wraps on two lines at 375px.

## Phase 2: staff screens

Words only: string literals and JSX text. No layout, logic, prop, code, CSV/XLSX header or audit-string change. "This removes " prefix (matched by AssessmentForm) kept. Staff copy now says "candidate" (not "student"), "Branch" (not "Department"), "college" (not "institution"), "average" (not "mean"), and every changed error or empty state names the next step.

Files changed (43):
- src/app/console: layout.tsx, page.tsx, actions.ts, people-actions.ts, drive-actions.ts, interview-actions.ts, retest-actions.ts, assessments/page.tsx, assessments/new/page.tsx, assessments/[id]/page.tsx, attempts/[id]/page.tsx, candidates/page.tsx, candidates/roles/page.tsx, candidates/[id]/page.tsx, colleges/page.tsx, admins/page.tsx, monitor/page.tsx, violations/page.tsx, results/page.tsx, analytics/page.tsx, subjects/page.tsx, settings/page.tsx, interviews/page.tsx, interviews/[bookingId]/page.tsx, drives/[id]/page.tsx, questions/page.tsx, questions/dsa/page.tsx, questions/ai/page.tsx, questions/new/page.tsx
- src/app/account: actions.ts, calendar/page.tsx
- src/components: AiDraftPanel, AssessmentForm, BookInterview, CollegePicker, CommentThread, DownloadCredentials, ImportCandidates, QuestionForm, RetestPanel, RoundDecisions, SendCredentials, StudentHrTools (.tsx)

| Check | Result |
|---|---|
| `npx tsc --noEmit -p .` | PASS (exit 0, no output) |
| `npm run -s lint` | PASS (no ESLint warnings or errors) |
| `node --import tsx --test "tests/**/*.test.ts"` | PASS 364/364 (no test pinned an old staff string) |
| `npm run -s build` | PASS (compiled successfully) |

Not checked in a browser. Left alone: messages built in src/lib (mail errors, sheet errors, daily cap), shared ui/forms components used by candidate screens, the default candidate instructions in assessments/new (candidate-facing), badge status words from enum values.
