# FEATURE SPECIFICATION

Status: Draft
<!-- Set to "Status: Approved" only after the human approves this spec. -->

## 1. Feature Name
Notify students: HR emails students at the three moments that matter.

## 2. Problem
Students learn about a test, a next round or an interview only if someone tells them outside the app. HR copies links into WhatsApp or email by hand, and some students never hear.

## 3. User Story
As HR, I press one button and every student who needs to know gets a short email with what happened, the link, and the time.

## 4. Scope
### In Scope
1. **Test is open:** on a test's Assignments tab, "Email students" sends each assigned student who hasn't started the test name, its link and closing time.
2. **Next round:** on a drive round, "Email students" sends each student moved on to this round that they're in, what the round is, and (for a test round) the link.
3. **Interview booked:** when HR books, reschedules or cancels an interview, the student gets the date, time (IST) and Meet link, or the cancellation. On by default, with a checkbox to skip.

### Out of Scope
SMS / WhatsApp, students replying, reminders before a deadline, emails to students without an email address (listed instead), bounce handling.

## 5. Functional Requirements
- FR-1: Each send shows a preview count first: "Email 142 students? 8 have no email and are skipped."
- FR-2: Uses the existing SMTP settings, batches, daily cap and EmailLog (src/lib/mail.ts). No passwords are ever included.
- FR-3: A student gets at most one "test is open" and one "next round" email per test/round unless HR presses "Send again", which skips students already emailed in the last hour.
- FR-4: Results: "Sent 134, failed 0, skipped 8 (no email)" with failed rows retryable, as in credentials email.
- FR-5: Copy follows specs/features/copy-voice §6.

## 6. Business Rules
- Super Admin and HR only. College Admins, Interviewers and Viewers never see the buttons.
- Emails go only to students in scope of that test/round; the server recomputes the list, never trusts the browser.
- If SMTP isn't set up, buttons show "Set up email in Settings first" and send nothing.

## 7. User Journey
HR opens the test's Assignments tab -> "Email students" -> sees the count -> confirms -> sees the result.

## 8. Edge Cases
- Student without email: skipped and listed.
- Student already started or finished the test: not emailed for "test is open".
- Interview cancelled before the booked email went out: the student gets only the cancellation.
- SMTP blocked by the host (Railway Hobby blocks outbound SMTP): every send fails; the result says so and nothing else breaks.

## 9. Data Requirements
EmailLog gains a `kind` value per email type (TEST_OPEN, NEXT_ROUND, INTERVIEW) and the test/round/booking id, to enforce FR-3. Additive.

## 10. API Requirements
Server actions only; no new public API.

## 11. Acceptance Criteria
- AC-1: "Test is open" emails only assigned students who haven't started, with the right link and closing time.
- AC-2: "Next round" emails only students moved on to that round.
- AC-3: Booking, rescheduling and cancelling an interview emails the student (unless HR unticks it).
- AC-4: Students without email are skipped and listed; no password appears in any email.
- AC-5: Pressing the button twice within an hour does not email anyone twice.
- AC-6: Only Super Admin and HR can send.

## 12. Non-Functional Requirements
Up to 5,000 students per send within the existing batch limits.

## 13. Dependencies
Working SMTP in production. On Railway's Hobby plan outbound SMTP is blocked, so this needs Railway Pro or an email API. Open question below.

## 14. Open Questions
1. Is the Railway plan Pro (SMTP works), or should email go through an HTTP email API (for example Brevo, already used by PlanX)?

## 15. Definition of Done
ACs pass locally with Mailpit, tests added, live send verified once SMTP works.
