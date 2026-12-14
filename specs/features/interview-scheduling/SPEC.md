# FEATURE SPECIFICATION

Status: Approved (owner, 2026-12-12)
<!-- Set to "Status: Approved" only after the human approves this spec.
     Code edits are blocked until then. Set "Status: Done" when shipped. -->

## 1. Feature Name
Interview scheduling with Google Calendar, and interviewer scorecards

## 2. Problem
Interview rounds in a hiring drive are a Pass / Fail mark set by HR. There is no way to assign an interviewer, book a
time, block the interviewer's calendar, or capture what the interviewer thought. HR does this by hand in Google
Calendar and chat, and interviewers in later rounds start with no notes from earlier ones.

## 3. User Story
As HR, I want to book an interviewer and a free slot for each shortlisted student, with the interviewer's Google
Calendar blocked automatically, so that interviews happen without back-and-forth.
As an interviewer, I want to see earlier rounds' feedback and submit a scorecard after the interview, so that HR can
decide and later interviewers know what was found.

## 4. Scope
### In Scope
- Interviewers (role INTERVIEWER, also HR and Super Admin) connect their own Google Calendar once (OAuth).
- HR books an interview for a student in an interview round: interviewer, date, start time, length.
- The app checks the interviewer's free/busy and refuses a slot that overlaps a busy time.
- Booking creates a Google Calendar event on the interviewer's calendar with a Google Meet link, inviting the
  interviewer and the student's email.
- HR can reschedule or cancel; the calendar event is updated or deleted to match.
- Per interview round, HR sets the scorecard criteria (1 to 8 named criteria, each rated 1-5).
- After the interview the assigned interviewer submits a scorecard: a rating per criterion, a recommendation
  (Hire / No hire / Hold), and written feedback.
- HR still sets the round's Pass / Fail decision (as today); the scorecard is shown next to it.
- Scorecards appear on the student's drive trail. Interviewers of later rounds see earlier scorecards read-only.
- An interviewer sees their own upcoming and past interviews on one page.

### Out of Scope
- Microsoft / Outlook calendars.
- Workspace-wide (domain-wide delegation) access.
- Students self-booking slots; panel interviews with more than one interviewer.
- Reminders beyond Google Calendar's own.
- Interviewer decides the round result directly.
- Video recording or transcripts.

## 5. Functional Requirements
FR-001: Account page has "Connect Google Calendar" / "Disconnect" for INTERVIEWER, HR and SUPER_ADMIN. Scopes:
  calendar events and free/busy only (least privilege).
FR-002: Interview round page lists students in the round with: interviewer, time, status (Not booked, Booked,
  Done, Cancelled), recommendation, HR decision.
FR-003: "Book" on a student: pick a connected interviewer, date, start, length (30/45/60/90 min, default 45).
  The app checks free/busy for that window and blocks the booking if busy.
FR-004: On booking, create the event (title "Interview: <student> · <drive> round <n>", Meet link, attendees
  interviewer + student email). Store the event id.
FR-005: Reschedule moves the event; Cancel deletes it. Both update Google first, then the app.
FR-006: HR edits the round's criteria list before or after bookings; existing scorecards keep the criteria they
  were scored on.
FR-007: The assigned interviewer submits or edits a scorecard for their interview until HR sets the decision.
FR-008: Student trail and candidate page show each round's scorecard (ratings, recommendation, notes, interviewer).
FR-009: "My interviews" page for interviewers: upcoming and past, with a link to submit the scorecard.

## 6. Business Rules
BR-001: Only connected interviewers can be booked.
BR-002: One active booking per student per round.
BR-003: Only the assigned interviewer, HR and Super Admin can write a scorecard; College Admins cannot see them.
BR-004: An interviewer sees scorecards only for students they are booked with in this drive.
BR-005: HR's decision is the gate to the next round; the recommendation never moves a student by itself.
  HR's decision stays Pass / Fail / Pending: Hire and No hire guide it, Hold means HR leaves it Pending for now.
BR-006: Refresh tokens are stored encrypted with a server key; never sent to the browser or logged.
BR-007: Times are entered and shown in Asia/Kolkata (IST).

## 7. User Journey
1. Interviewer opens Account, clicks Connect Google Calendar, approves on Google, returns connected.
2. HR opens a drive's interview round, sets the criteria, clicks Book on a student, picks an interviewer and a
   time, sees it is free, confirms. The interviewer and student get the calendar invite with a Meet link.
3. Interviewer opens My interviews, opens the student, reads earlier rounds' scorecards, runs the interview,
   submits the scorecard.
4. HR sees the recommendation and sets Pass / Fail as today.

## 8. Edge Cases
- Interviewer disconnects or revokes access on Google: their future bookings show "Calendar disconnected"; HR can
  reassign. Booking with them is refused.
- Google API fails or times out on booking: nothing is saved in the app; HR sees an error and can retry.
- Event deleted in Google by hand: the app shows the booking as is; Reschedule recreates the event.
- Two HR users book the same interviewer for the same slot at once: the second booking re-checks free/busy and fails.
- Student has no email: booking still works, invite goes to the interviewer only, with a warning.
- Student's decision in the previous round is undone after booking: booking stays, flagged; HR cancels.
- Scorecard edit after HR's decision: refused.
- Unauthorized access to another interviewer's scorecard: 404.

## 9. Data Requirements
- `CalendarConnection { userId unique, googleEmail, refreshTokenEnc, scopes, connectedAt, revokedAt? }`
- `InterviewBooking { id, roundId, studentId, interviewerId, startsAt, minutes, eventId?, meetUrl?, status
  BOOKED|CANCELLED|DONE, createdById }`; one BOOKED booking per (roundId, studentId).
- `DriveRound.criteria String[]` (interview rounds).
- `Scorecard { id, bookingId unique, ratings Json {criterion: 1-5}, recommendation HIRE|NO_HIRE|HOLD, notes ≤ 2,000,
  submittedAt, updatedAt }`
- Migration only; no change to existing tables beyond the new column on DriveRound.

## 10. API Requirements
- `GET /api/google/oauth/start` → redirect to Google; `GET /api/google/oauth/callback` → store tokens, redirect to
  Account. State parameter checked against the session.
- Server actions: bookInterview, rescheduleInterview, cancelInterview, setRoundCriteria, submitScorecard.
  Errors as `{ error }` per docs/API_CONTRACTS.md.

## 11. Acceptance Criteria
AC-001: An interviewer connects Google Calendar and the Account page shows the connected Google email.
AC-002: HR books a free slot; an event with a Meet link appears on the interviewer's Google Calendar and the
  student is invited.
AC-003: Booking a slot that overlaps a busy time is refused with a clear message, and no event is created.
AC-004: Reschedule moves the Google event; Cancel removes it.
AC-005: The assigned interviewer submits a scorecard with ratings, feedback and Hire / No hire / Hold; HR sees all
  three on the round page, and a Hold shows the student as Pending until HR decides.
AC-006: A later-round interviewer sees earlier scorecards read-only; an unassigned interviewer cannot.
AC-007: HR's Pass / Fail still decides who enters the next round; a recommendation alone moves no one.
AC-008: Revoking access on Google marks future bookings "Calendar disconnected" and blocks new bookings with
  that interviewer.
AC-009: No refresh token appears in the browser, logs or exports.

## 12. Non-Functional Requirements
- Security: OAuth with state check; least-privilege scopes; tokens encrypted at rest; entry in
  docs/SECURITY_REVIEW.md.
- Reliability: Google call first, database write second; failures leave no half booking.
- Accessibility: booking and scorecard forms keyboard usable, labelled.
- Performance: free/busy check under 2 s for one interviewer.

## 13. Dependencies
- Google Cloud project with the Calendar API, an OAuth client and consent screen (needs the owner's Google
  Workspace admin).
- New env vars: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, TOKEN_ENCRYPTION_KEY.
- Builds on hiring-drives (interview rounds) and people (INTERVIEWER role).

## 14. Open Questions
- Are all interviewers on the company Google Workspace? If yes the OAuth app can be "Internal" and skips Google's
  verification; if not, Google review is needed before more than 100 users can connect.
- Should the student get the calendar invite, or only the interviewer (with HR sharing the Meet link)?

## 15. Definition of Done
Every acceptance criterion verified on the local copy with a real Google account, security review recorded,
CHANGELOG and docs updated.
