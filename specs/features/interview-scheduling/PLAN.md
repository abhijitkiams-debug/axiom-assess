# Interview Scheduling Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** HR books an interviewer and a free slot per student in an interview round, the interviewer's Google
Calendar is blocked with a Meet link, and the interviewer submits a scorecard (ratings, feedback, Hire / No hire /
Hold) that later rounds can read.

**Architecture:** Pure rules in `src/lib/interviews.ts`, a fetch-based Google client in `src/lib/google-calendar.ts`,
server actions in `src/app/console/interview-actions.ts`, two OAuth routes, and pages. Tokens sealed with the
existing `seal()`. Schema additive via `prisma db push` (ADR-001).

**Tech Stack:** Next.js 14 App Router (server actions), Prisma + Postgres, zod, node:test via tsx.

**Spec:** specs/features/interview-scheduling/SPEC.md · Design: DESIGN.md · ADR-005.

## Global Constraints
- No new npm dependency; Google REST via `fetch` with `AbortSignal.timeout(10_000)`.
- Scopes exactly: `openid email https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.freebusy`.
- Refresh tokens: `seal(token, "google-refresh", { actorId: userId })`; never in client props, logs, audit meta, errors.
- Env: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`; unset client id = feature off, copy:
  "Google Calendar is not set up on this server."
- Lengths: 30, 45, 60, 90 minutes; default 45. Times entered and shown in Asia/Kolkata (IST, +05:30).
- Criteria: 1-8 per round, each 1-60 chars, unique (case-insensitive); ratings integers 1-5.
- Recommendation: HIRE | NO_HIRE | HOLD, labels "Hire" / "No hire" / "Hold". Notes ≤ 2,000 chars.
- Event title: `Interview: <student name> · <drive title> round <n>`.
- Roles: book/reschedule/cancel/criteria = SUPER_ADMIN, HR. Connect calendar and My interviews = INTERVIEWER, HR,
  SUPER_ADMIN. College Admins never see scorecards.
- HR's Pass / Fail (`decideRound`) is unchanged and remains the only gate to the next round.
- Checks: `node --import tsx --test "tests/**/*.test.ts"`, `npx tsc --noEmit -p .`, `npm run -s lint`, `npm run -s build`.
- No commits unless the owner asks.

## Review Focus
1. Booking a time in the past or with a malformed date/time → refused with a clear message (Task 1 test).
2. A slot that ends exactly when a busy block starts → allowed (Task 1 and Task 2 tests).
3. Criteria changed after a scorecard was saved → the old scorecard still shows its own criteria; a new submit must
   match the current list (Task 1 test + Task 7 rendering from the saved ratings keys).
4. Google returns an error body containing a token-like string → the thrown message contains no token (Task 2 test).
5. Scorecard submit after HR decided Pass / Fail → refused (Task 1 test of `canEditScorecard`).

---

### Task 1: Pure rules (`src/lib/interviews.ts`)

**Files:** Create `src/lib/interviews.ts`; Test `tests/unit/interviews.test.ts`.

**Interfaces — Produces:**
- `LENGTHS = [30, 45, 60, 90] as const`; `REC_LABEL: Record<Recommendation, string>`.
- `parseSlot(date: string, time: string, minutes: number, now?: Date): { start: Date; end: Date } | { error: string }`
  (`date` `YYYY-MM-DD`, `time` `HH:MM`, IST).
- `overlaps(a: { start: Date; end: Date }, b: { start: Date; end: Date }): boolean` (half-open intervals).
- `parseCriteria(input: string[]): string[] | { error: string }` (trims, drops blanks).
- `parseScorecard(input: unknown, criteria: string[]): { ratings: Record<string, number>; recommendation: Recommendation; notes: string } | { error: string }`.
- `canSeeScorecard(viewer: { id: string; role: Role }, interviewerIdsForStudentInDrive: string[]): boolean`
  (SUPER_ADMIN, HR, or a listed viewer id; never COLLEGE_ADMIN).
- `canEditScorecard(viewer: { id: string; role: Role }, booking: { interviewerId: string; status: BookingStatus }, decided: boolean): boolean`.
- `eventBody(p: { studentName: string; studentEmail: string | null; interviewerEmail: string; driveTitle: string; roundOrder: number; start: Date; end: Date; requestId: string }): object`
  (Calendar event JSON with a Meet `createRequest`; the student attendee is omitted when email is null).
- `fmtIST(d: Date): string` (e.g. "20 Dec 2026, 03:30 pm").

- [ ] **Step 1: Tests.** `parseSlot("2026-12-20","15:30",45, now)` → start `2026-12-20T10:00:00.000Z`, end +45 min;
  past time → `{ error: "Pick a time in the future." }`; `"2026-13-01"` or `"25:00"` → error; minutes 40 → error.
  `overlaps` 10-11 vs 11-12 → false; 10-11 vs 10:30-11:30 → true. `parseCriteria([])` → error; 9 items → error;
  `["Coding","coding"]` → error; 61 chars → error. `parseScorecard` with a missing or extra criterion → error;
  rating 0, 6 or 2.5 → error; recommendation "PASS" → error; notes of 2,001 chars → error.
  `canSeeScorecard`: HR true, SUPER_ADMIN true, listed INTERVIEWER true, unlisted INTERVIEWER false, COLLEGE_ADMIN
  false. `canEditScorecard`: decided → false; another interviewer → false; CANCELLED → false; HR on BOOKED → true.
  `eventBody` with `studentEmail: null` → one attendee; summary exactly per Global Constraints.
- [ ] **Step 2:** `node --import tsx --test tests/unit/interviews.test.ts` — Expected: FAIL (module missing).
- [ ] **Step 3:** Implement. Until Task 3 adds the enums, declare local string unions with the same members.
- [ ] **Step 4:** Run again — Expected: PASS.

### Task 2: Google client (`src/lib/google-calendar.ts`)

**Files:** Create `src/lib/google-calendar.ts`; Test `tests/unit/google-calendar.test.ts`.

**Interfaces — Produces** (each network function takes an optional last argument `f: typeof fetch = fetch`):
- `googleConfigured(): boolean`; `SCOPES: string`.
- `authUrl(state: string): string`.
- `exchangeCode(code: string, f?): Promise<{ refreshToken: string; email: string }>`.
- `refreshAccess(refreshToken: string, f?): Promise<string>`; throws `CalendarDisconnected` on `invalid_grant`.
- `class CalendarDisconnected extends Error`; `class GoogleError extends Error` (message `Google Calendar error (<status>)`, never the body).
- `isFree(access: string, start: Date, end: Date, f?): Promise<boolean>`.
- `createEvent(access: string, body: object, f?): Promise<{ eventId: string; meetUrl: string | null }>`.
- `moveEvent(access: string, eventId: string, start: Date, end: Date, f?): Promise<"moved" | "missing">`.
- `deleteEvent(access: string, eventId: string, f?): Promise<void>` (404/410 count as done).
- `revoke(refreshToken: string, f?): Promise<void>` (never throws).

- [ ] **Step 1: Tests** with a stub `f` that records requests: `authUrl` contains `access_type=offline`,
  `prompt=consent`, the scopes and the state; `exchangeCode` posts `grant_type=authorization_code` and reads the
  email from the id_token payload; `refreshAccess` on 400 `{"error":"invalid_grant"}` → `CalendarDisconnected`;
  `isFree` with an overlapping busy block → false, an adjacent one → true; `createEvent` URL has
  `conferenceDataVersion=1&sendUpdates=all` and returns `hangoutLink` as `meetUrl`; `deleteEvent` on 410 resolves;
  a 500 whose body contains `"ya29.secret"` → `GoogleError` whose message has no `ya29`.
- [ ] **Step 2:** Run the file — Expected: FAIL.
- [ ] **Step 3:** Implement against `https://accounts.google.com/o/oauth2/v2/auth`, `https://oauth2.googleapis.com/token`,
  `https://www.googleapis.com/calendar/v3/freeBusy`, `https://www.googleapis.com/calendar/v3/calendars/primary/events`,
  `https://oauth2.googleapis.com/revoke`.
- [ ] **Step 4:** Run — Expected: PASS.

### Task 3: Schema

**Files:** Modify `prisma/schema.prisma` (models per DESIGN §2; `User` back-relations `calendar CalendarConnection?`,
`bookingsAsStudent` (`BookingStudent`), `bookingsAsInterviewer` (`BookingInterviewer`); `DriveRound` gains
`criteria String[] @default([])` and `bookings InterviewBooking[]`); `docs/DATA_MODEL.md`; `.env.example` (three
GOOGLE_* lines with a comment).

- [ ] **Step 1:** `npx prisma validate && npx prisma generate` — Expected: success.
- [ ] **Step 2:** Switch Task 1's local unions to the `@prisma/client` enums; `npx tsc --noEmit -p .` — Expected: clean.
- [ ] **Step 3:** Rebuild the local copy (compose `copycheck`); `db push` applies without `--accept-data-loss` —
  Expected: app healthy, `InterviewBooking`, `Scorecard`, `CalendarConnection` tables present.

### Task 4: Server side — calendar helpers, actions, OAuth routes

**Files:** Create `src/lib/calendar-server.ts`, `src/app/console/interview-actions.ts`,
`src/app/api/google/oauth/start/route.ts`, `src/app/api/google/oauth/callback/route.ts`; Modify `docs/SECURITY_REVIEW.md`.

**Interfaces — Consumes:** Task 1 and Task 2 exports; `seal`/`open`; `loadBoard`; `requireRole`, `audit`.
**Produces:**
- `calendar-server.ts`: `accessFor(userId: string): Promise<string>` (opens the sealed token, `refreshAccess`; on
  `CalendarDisconnected` sets `revokedAt` and rethrows); `connectedStaff(): Promise<{ id: string; name: string; googleEmail: string }[]>`
  (active INTERVIEWER/HR/SUPER_ADMIN with a non-revoked connection).
- Actions, all `Promise<ActionResult>`: `setRoundCriteria(roundId: string, criteria: string[])`,
  `bookInterview(input: unknown)` (`{ roundId, studentId, interviewerId, date, time, minutes }`),
  `rescheduleInterview(input: unknown)` (`{ bookingId, interviewerId, date, time, minutes }`),
  `cancelInterview(bookingId: string)`, `submitScorecard(input: unknown)` (`{ bookingId, ratings, recommendation, notes }`),
  `disconnectCalendar()`.
- Membership: `loadBoard(round.driveId)` → the student's row → `cells[round.order - 1].admitted`; not admitted →
  "This student isn't in this round."
- Booking order per DESIGN §5. Error copy: busy → "That time is busy on <name>'s calendar. Pick another.";
  not connected → "<name> hasn't connected Google Calendar."; revoked → "<name>'s Google Calendar is disconnected.
  Ask them to reconnect, or pick someone else."; Google failure → "Couldn't reach Google Calendar. Nothing was
  booked. Try again."; student without email → success message adds "The student has no email, so only the
  interviewer was invited."
- Audit actions: `calendar.connect`, `calendar.disconnect`, `interview.book`, `interview.reschedule`,
  `interview.cancel`, `interview.criteria`, `interview.scorecard`; meta never holds tokens or notes.

- [ ] **Step 1:** Implement; `npx tsc --noEmit -p .` and `npm run -s lint` — Expected: clean.
- [ ] **Step 2:** Unit suite — Expected: PASS (no regressions).
- [ ] **Step 3:** Add the security review entry (scopes, sealed token bound to owner, sealed OAuth state with 10 min
  expiry bound to the user, student email sent to Google, College Admin exclusion).

### Task 5: Account calendar page and navigation

**Files:** Create `src/app/account/calendar/page.tsx`; Modify `src/app/console/layout.tsx` ("My interviews"
`/console/interviews` for INTERVIEWER/HR/SUPER_ADMIN) and the sidebar user block ("Google Calendar" link under
"Change password" for the same roles).

- [ ] **Step 1:** States: not set up (copy per Global Constraints); not connected (Connect → `/api/google/oauth/start`);
  connected (Google email, Disconnect with confirm); `?connected=1` → "Google Calendar connected."; `?error=1` →
  "Couldn't connect Google Calendar. Try again."
- [ ] **Step 2:** `npm run -s build` — Expected: success.

### Task 6: Interview round page — booking and criteria

**Files:** Modify `src/app/console/drives/[id]/rounds/[roundId]/page.tsx`, `src/components/RoundDecisions.tsx`
(interview rounds only); Create `src/components/BookInterview.tsx`, `src/components/RoundCriteria.tsx`.

- [ ] **Step 1:** Rows gain Interviewer, Time (`fmtIST`), Status (Not booked / Booked / Done / Cancelled, or
  "Calendar disconnected" when the interviewer's connection is revoked) and a Recommendation badge; actions Book,
  Reschedule, Cancel (Cancel confirms). Book form: connected-staff select, date, time, length (default 45).
  Disabled with the not-set-up copy when `googleConfigured()` is false. Criteria card: one criterion per line,
  saved with `setRoundCriteria`.
- [ ] **Step 2:** `npm run -s build` — Expected: success.

### Task 7: My interviews, scorecard page, trail

**Files:** Create `src/app/console/interviews/page.tsx`, `src/app/console/interviews/[bookingId]/page.tsx`,
`src/components/ScorecardForm.tsx`; Modify `src/app/console/candidates/[id]/page.tsx` (drive trail shows the
recommendation and links the scorecard; hidden for COLLEGE_ADMIN).

- [ ] **Step 1:** List: the viewer's BOOKED/DONE bookings, upcoming first, then past; Meet link; "Scorecard due" or
  "Scorecard sent". Detail: 404 unless the viewer is the assigned interviewer, HR or Super Admin; shows the student,
  earlier rounds' scorecards in this drive read-only (rendered from each scorecard's own ratings keys), and
  `ScorecardForm` when `canEditScorecard` (1-5 radio group per criterion, recommendation radios, notes with a
  2,000-character counter).
- [ ] **Step 2:** `npm run -s build` — Expected: success.

### Task 8: Verify and close

- [ ] **Step 1:** Full checks (Global Constraints) — Expected: all green; record in TESTS.md mapped to AC-001..AC-009.
- [ ] **Step 2:** Local browser check without Google configured: not-set-up states show; existing interview rounds
  and Pass / Fail unchanged.
- [ ] **Step 3:** Local browser check with a real Google test account and OAuth client (owner supplies): AC-001..AC-008.
- [ ] **Step 4:** TECH_DEBT (no access-token cache; booking race), CHANGELOG, docs/API_CONTRACTS.md,
  docs/PROJECT_MAP.md; REVIEW.md after code review.
