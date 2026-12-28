# REVIEW: Openings

## Release 10 (2026-12-28)
Two independent reviews, code and security, each without the other's notes. Every fix marked "test" has a test that failed first.

| # | Finding | Outcome |
|---|---|---|
| 1 | Applying with someone else's email gave a link that could show and withdraw their application, once HR marked the two as one person | Fixed, test. **Changes the approved design:** each link speaks only for its own application |
| 2 | A form with thousands of fields could hold the server | Fixed, test: at most 20 |
| 3 | Many slow files at once could hold the file reader | Fixed, test: 5 at once, 8 seconds each |
| 4 | The middleware copied every upload before the limits ran | Fixed, test: it leaves that one route out, and the route checks the sender itself |
| 5 | An email typed with capitals made an account that didn't match later | Fixed, test |
| 6 | Someone who withdrew couldn't be moved in when they applied again | Fixed, test |
| 7 | "Turn down everyone" could act on a job reopened a moment before | Fixed, test |
| 8 | A test taken before the application was hidden, and later deleted, with it | Fixed, test: only what came after moving in |
| 9 | Someone who withdrew stayed on the leaderboard and could get an offer | Fixed, test: checked again when it is submitted and approved |
| 10 | Resume access was wider than the job | Fixed, test: only the interviewer booked, or the team of a test of that job the person took |
| 11 | Deleting a candidate left their applications and resumes | Fixed, test |
| 12 | Undoing an import removed a location a job used | Fixed, test |

Found while checking, and fixed:
- With 2,000 applicants the last page of the list took 9 s: possible duplicates were worked out for every person against every other. Now 1.5 s.
- The rounds list and the round page ran wider than a phone. Older than openings, but interviews are now booked there.

**Rulings**
- An offer past its last day still reads "Offer" on the status page: HR may extend it.
- The clean-up deletes an account made for one job even if the same email has another application waiting. Nothing is lost: that one gets its own account when moved in.
- A web address a company has given up can be taken by another. There is only one company until release 4.

**Left as they are:** see KNOWN_ISSUES, Openings.

## Release 11 (2026-12-28)
Two independent reviews again, code and security. They read the code before the fixes below; nobody but the author has reviewed the fixes.

How each fix is proven: **failed first** = its test was seen to fail before the fix. **Rule off** = the test was written with the fix, then seen to fail with the rule switched off. **Read** = no test shows it.

| # | Finding | Outcome | Proof |
|---|---|---|---|
| 1 | BR-5 missed someone who applied but wasn't moved in: HR could make them an offer through their account | Fixed: `yours` also matches the account by its email | Failed first |
| 2 | A decision in a campus drive, outside any job, wasn't checked | Fixed | Rule off |
| 3 | HR could reset the password of someone they referred, then sit their test or answer their offer | Fixed: reset, on/off, bulk reset, import, and linking the account to an employee | Reset and on/off: rule off. Linking: a test, not seen to fail. Bulk reset and import: read; they use the same check |
| 4 | Scorecards, interviews, re-tests, and ending, extending or cancelling a test weren't checked | Fixed. An interviewer who isn't HR may still score someone they referred: the rule is about HR, and the booking was someone else's choice | Rule off. Booking and moving through Google: read |
| 5 | The numbers by source ignored a corrected referrer | Fixed: the source follows; the old one is in the log | Failed first |
| 6 | Applying again with someone else's email could show an employee how far that person got | Fixed: a merged application reads "Received" until HR names the referrer | Failed first |
| 7 | "Passed" for the last round dropped when a selected person was turned down | Fixed | Failed first |
| 8 | An employee could refer themselves with the email they once applied with | Fixed | Failed first |
| 9 | Deleting many candidates stopped at the first one referred | Fixed: skipped and counted | Read |
| 10 | HR's list took 5 to 6 s with 5,000 applicants (found while checking). **Release 10 on live has this too**; it had no applicants when last counted | Fixed: 0.2 s. Under the company lock Postgres uses no index when the condition holds a `COALESCE` | Failed first |
| 11 | Every "Copy your link" button had the same name for a screen reader | Fixed | Seen in the browser |

**Rulings**
- Someone who applies with an email Axiom doesn't know counts as another person, for referrals and for BR-5.
- HR staff are recognised by their linked employee record, or by a work email equal to their sign-in email. Without either, BR-5 can't see them.
- Ticking a joining task isn't a decision.
- The check covers candidate accounts. Once someone signs in as an employee, HR who referred them can reset their password like anyone else's.
