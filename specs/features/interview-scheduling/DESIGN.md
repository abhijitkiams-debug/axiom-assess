# DESIGN: Interview scheduling with Google Calendar, and interviewer scorecards

Spec: SPEC.md (Approved 2026-12-12). Design approved by owner 2026-12-12. ADR: docs/decisions/ADR-005-google-calendar-per-user-oauth.md.

## 1. Shape
Three new pieces, everything else reused:

| Piece | Where | Reuses |
|---|---|---|
| Google client (OAuth, free/busy, events) | `src/lib/google-calendar.ts` | plain `fetch`, `seal`/`open` from `src/lib/secrets.ts` |
| Pure rules (IST slot parsing, overlap, scorecard validation, who-sees-what) | `src/lib/interviews.ts` | zod, `isHiringAdmin` |
| Actions | `src/app/console/interview-actions.ts` | `requireRole`, `audit`, `revalidatePath`, `ActionResult` |

No new dependency: Google's REST endpoints are called with `fetch` (ADR-005).

## 2. Data (additive, `prisma db push`, ADR-001)
```prisma
model CalendarConnection {
  userId          String   @id
  user            User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  googleEmail     String
  refreshTokenEnc String   // seal(token, "google-refresh", { actorId: userId })
  connectedAt     DateTime @default(now())
  revokedAt       DateTime?
}

enum BookingStatus { BOOKED CANCELLED DONE }
enum Recommendation { HIRE NO_HIRE HOLD }

model InterviewBooking {
  id            String        @id @default(cuid())
  roundId       String
  round         DriveRound    @relation(fields: [roundId], references: [id], onDelete: Cascade)
  studentId     String
  student       User          @relation("BookingStudent", fields: [studentId], references: [id], onDelete: Cascade)
  interviewerId String
  interviewer   User          @relation("BookingInterviewer", fields: [interviewerId], references: [id])
  startsAt      DateTime
  minutes       Int
  status        BookingStatus @default(BOOKED)
  eventId       String?
  meetUrl       String?
  createdById   String
  createdAt     DateTime      @default(now())
  scorecard     Scorecard?
  @@unique([roundId, studentId])          // one row per student per round; cancel/rebook reuse it
  @@index([interviewerId, startsAt])
}

model Scorecard {
  bookingId      String           @id
  booking        InterviewBooking @relation(fields: [bookingId], references: [id], onDelete: Cascade)
  ratings        Json             // { "<criterion>": 1..5 }, criteria as they were when scored
  recommendation Recommendation
  notes          String           @default("")   // ≤ 2,000
  submittedAt    DateTime         @default(now())
  updatedAt      DateTime         @updatedAt
}
```
`DriveRound` gains `criteria String[] @default([])`. All new tables; the one new column is not unique, so no
`scripts/pre-push.sql` entry is needed.

Ruling: one booking row per (round, student), not a partial unique on BOOKED. Prisma cannot express a partial
unique, and reusing the row on rebook keeps it simple; the audit log keeps the history.

Ruling: no `TOKEN_ENCRYPTION_KEY`. The spec named it, but the app already has `SETTINGS_KEY` + `seal()` for exactly
this (SMTP password, AI keys). The purpose string `google-refresh` and `actorId` bind each token to its owner.
Cost if wrong: rotating SETTINGS_KEY means every interviewer reconnects Google once.

## 3. Google integration (`src/lib/google-calendar.ts`)
- Scopes: `openid email https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.freebusy`.
- `authUrl(state)`: `access_type=offline`, `prompt=consent` (always returns a refresh token).
- `exchangeCode(code)` → `{ refreshToken, email }` (email from the id_token payload, received directly from
  Google's token endpoint over TLS, so no signature check is needed for this use).
- `accessToken(userId)`: refresh-token grant on every call. `invalid_grant` → set `revokedAt`, throw
  `CalendarDisconnected`. Shortcut: no access-token cache (one extra Google round-trip per booking).
- `isFree(userId, start, end)`: `POST /calendar/v3/freeBusy` on `primary`; free if no busy block overlaps.
- `createEvent(...)`: `POST /calendar/v3/calendars/primary/events?conferenceDataVersion=1&sendUpdates=all` with
  `conferenceData.createRequest` (hangoutsMeet, requestId = booking id) → `{ eventId, meetUrl }`.
- `moveEvent`, `deleteEvent`: `PATCH` / `DELETE` with `sendUpdates=all`. A 404/410 on delete counts as done.
- Every call has a 10 s timeout. Error messages never include tokens.
- `fetch` is passed in (default global) so unit tests stub Google.

Env: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` (the exact URI registered in Google, e.g.
`https://axiom-assess-production.up.railway.app/api/google/oauth/callback`). If `GOOGLE_CLIENT_ID` is unset, the
feature shows "Google Calendar is not set up on this server" and booking is off; nothing else changes.

## 4. OAuth routes
- `GET /api/google/oauth/start` (INTERVIEWER, HR, SUPER_ADMIN): state = `seal({ n: random }, "google-oauth",
  { ttlSec: 600, actorId: u.id })`; redirect to `authUrl(state)`.
- `GET /api/google/oauth/callback`: `requireRole` again, `open(state, "google-oauth", { actorId: u.id })` (rejects
  forged, expired or other-user state), exchange the code, upsert `CalendarConnection` (clears `revokedAt`), audit
  `calendar.connect`, redirect `/account/calendar?connected=1`. Any error → `/account/calendar?error=1`.
- Disconnect (server action): revoke at Google (best effort), delete the row, audit `calendar.disconnect`.

## 5. Actions (`interview-actions.ts`)
All validate input with zod and return `{ error }` / `{ ok, message }`.
- `setRoundCriteria(roundId, criteria[])` HR: interview rounds only; 1-8 names, each 1-60 chars, unique.
- `bookInterview({ roundId, studentId, interviewerId, date, time, minutes })` HR:
  1. student is in the round (same membership rule as `loadBoard`); interviewer connected and not revoked;
     minutes ∈ {30, 45, 60, 90}; start in the future.
  2. no BOOKED row for this interviewer overlapping the slot; `isFree` on Google.
  3. `createEvent`, then upsert the booking (BOOKED). If the DB write fails, `deleteEvent` (compensate).
  4. audit `interview.book`.
- `rescheduleInterview(bookingId, { interviewerId?, date, time, minutes })` HR: same checks; same interviewer →
  `moveEvent` (404 → create); new interviewer → create on theirs, delete on the old. Refused once a scorecard
  exists.
- `cancelInterview(bookingId)` HR: `deleteEvent`, status CANCELLED.
- `submitScorecard(bookingId, { ratings, recommendation, notes })` assigned interviewer, HR or Super Admin:
  booking BOOKED or DONE; no RoundDecision yet for (round, student); ratings keys equal the round's current
  criteria, values 1-5; notes ≤ 2,000. Upsert; booking → DONE. Audit `interview.scorecard`.
- HR's Pass / Fail stays `decideRound` (unchanged). Hold needs no code: no decision means Pending.

Concurrency: two HR users booking the same interviewer in the same second can both pass the checks. Accepted and
recorded in TECH_DEBT (fix: `pg_advisory_xact_lock` on the interviewer around steps 2-3).

## 6. Pages
- `/account/calendar` (INTERVIEWER, HR, SUPER_ADMIN): connected Google email / disconnected / not set up, with
  Connect / Disconnect. Linked in the sidebar under "Change password".
- Interview round page (existing, HR): new columns Interviewer, Time (IST), Status, Recommendation; a Criteria
  card; per row Book / Reschedule / Cancel (client form: connected staff, date, time, length). Shows
  "Calendar disconnected" when the interviewer's connection is revoked.
- `/console/interviews` "My interviews" (INTERVIEWER, HR, SUPER_ADMIN): the user's BOOKED/DONE bookings,
  upcoming first, with Meet link and scorecard state. In the sidebar for those roles.
- `/console/interviews/[bookingId]`: student summary, earlier rounds' scorecards in this drive (read-only), and
  the scorecard form. Assigned interviewer, HR and Super Admin only; anyone else gets 404.
- Student drive trail (round page row and candidate page): recommendation badge; scorecard opens on click.
  College Admins never see scorecards.

## 7. Security
- Least-privilege scopes; refresh token encrypted at rest and bound to its owner; never in client props, logs,
  audit metadata or exports.
- OAuth state is sealed, expires in 10 minutes and is bound to the signed-in user.
- Server-side role checks on every action and page; the visibility rule (`canSeeScorecard`) is a pure, tested function.
- The student's email goes to Google as an attendee when present: personal data leaving the app to the company's
  own Google Workspace. Recorded in docs/SECURITY_REVIEW.md.

## 8. Backward compatibility
Additive only. Existing interview rounds work with no criteria and no bookings; Pass / Fail unchanged. With Google
not configured the app behaves as today, plus a "not set up" notice.

## 9. Failure modes
| Failure | Result |
|---|---|
| Google down / timeout on book | error shown, nothing saved |
| DB write fails after the event is created | event deleted; if that also fails, logged with the booking id only |
| Interviewer revoked on Google | next call sets revokedAt; UI shows "Calendar disconnected"; HR reassigns |
| Event deleted in Google by hand | booking unchanged; reschedule recreates it |

## 10. Tests
- `tests/unit/interviews.test.ts`: IST parsing, overlap, criteria and scorecard validation, `canSeeScorecard`,
  event body (title, attendees, no-email case).
- `tests/unit/google-calendar.test.ts` (stubbed fetch): token refresh, invalid_grant → disconnected, free/busy
  overlap, create-event parsing, delete 404 treated as done, no token in error messages.
- Local browser check with a real Google test account for AC-001..AC-008 (needs the OAuth client).
