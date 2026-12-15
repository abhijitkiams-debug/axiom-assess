# REVIEW: interview-scheduling

2026-12-12. Final whole-change review by a fresh reviewer (Opus, code-reviewer); one fix pass by the implementer.

## Findings
| # | Severity | Finding | Outcome |
|---|---|---|---|
| 1 | Important | Rescheduling to a slot overlapping its own current slot was refused: Google freeBusy still counts the booking's own event | Fixed: same-calendar moves check `events.list` and ignore the booking's event (`isFreeExcept`); test RED→GREEN |
| 2 | Important | Two HR users booking at once could both create Google events (one left stray) or double-book an interviewer's slot | Fixed: the row is claimed before any Google call (`claimBooking` / `releaseClaim`); a racing booking for the same interviewer sees the claim, so at worst both are refused; 4 tests RED→GREEN |
| 3 | Important | A failed save after a reschedule left Google and the app out of step | Fixed: on save failure the new event is deleted or the moved one moved back; the old interviewer's event is deleted only after the save. No automated test (no DB harness, TECH_DEBT 9, 12) |
| 4 | Important | A booked student taken out of the round vanished from HR's round page, with no Cancel | Fixed: such rows stay, flagged "Booked · no longer in this round"; browser check RED→GREEN |
| 5 | Minor | A cancelled interviewer can still open the booking URL and read earlier scorecards | Deferred |
| 6 | Minor | A scorecard sent before the interview time marks it DONE and hides Cancel / Reschedule | Deferred |
| 7 | Minor | A scorecard HR writes is labelled "by <interviewer>" | Deferred |
| 8 | Minor | The candidate trail shows only the recommendation (FR-008 also lists ratings and notes); it links to the full scorecard | Deferred |

## Checked clean by the reviewer
OAuth state (sealed, 10 min, bound to the user, checked before the code exchange); refresh tokens sealed, never returned or logged; role checks and bookingId / roundId access; IST/UTC handling; past and malformed times; adjacent slots; scorecards rendered from their own criteria; scorecard lock after HR decides.

## Not verified
Real Google behaviour (connect, freeBusy, event create / move / delete, Meet link, revoke). Needs an OAuth client from the owner; see TESTS.md.

## Verification after fixes
Unit 347/347, tsc clean, lint clean, `next build` success, local browser check of finding 4.

## Deferred minors: fixed 2026-12-15
All four deferred minors are fixed under specs/bugs/interview-scorecard-gaps (cancelled interviewer access, scorecard opens at start time, author shown, average rating on the trail).
