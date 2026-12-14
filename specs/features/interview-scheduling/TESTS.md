# TESTS: interview-scheduling

Run on 2026-12-12, on main, uncommitted.

## Automated
| Command | Result |
|---|---|
| `node --import tsx --test "tests/**/*.test.ts"` | 347 pass, 0 fail (new: 10 in tests/unit/interviews.test.ts, 9 in tests/unit/google-calendar.test.ts, 4 in tests/unit/interview-claim.test.ts) |
| `npx tsc --noEmit -p .` | clean |
| `npm run -s lint` | no warnings or errors |
| `npm run -s build` | success; new routes /account/calendar, /api/google/oauth/{start,callback}, /console/interviews, /console/interviews/[bookingId] |

## Local copy, no Google configured (copycheck, http://localhost:3100, seed users)
| AC | Check | Result |
|---|---|---|
| — | `prisma db push` on container start creates CalendarConnection, InterviewBooking, Scorecard | pass |
| — | HR round page (interview round): Interviewer / Time (IST) / Interview / Recommendation columns, "Calendar not set up", Scorecard criteria card | pass |
| — | Criteria with a case-insensitive duplicate refused ("Each criterion must be different."); valid list saved | pass |
| AC-005 | Interviewer (booking inserted in DB) sees it under My interviews → Past, "Scorecard due"; sends 4/3/5 + Hold + notes → "Scorecard saved.", booking DONE, audit `interview.scorecard` holds bookingId + recommendation only | pass |
| AC-005 | HR round page links the recommendation "Hold"; HR reads the notes | pass |
| AC-007 | Hold leaves the student's decision Pending (no RoundDecision row) | pass |
| BR-003 | College Admin and Viewer: scorecard page 404, round page carries no booking data | pass |
| — | After HR's Pass, the interviewer's scorecard shows "Locked: HR has decided this round." with no form | pass |
| — | /account/calendar without GOOGLE_* env: "Google Calendar is not set up on this server." | pass |

| — | After review: a BOOKED student taken out of the round still shows on HR's round page, flagged "Booked · no longer in this round"; the in-round count is unchanged | pass |

## Not run yet (needs an OAuth client from the owner)
AC-001, AC-002, AC-003, AC-004, AC-006 (second interviewer), AC-008 and the Google side of AC-009: connect, freeBusy refusal, event create / move / delete with Meet link, revoke → "Calendar disconnected".
