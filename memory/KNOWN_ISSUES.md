# Known issues

Bugs and limits that already exist, so they aren't mistaken for new
regressions. Remove an entry when it is fixed.

| # | Found | Area | Issue | Workaround | Severity |
|---|---|---|---|---|---|
| | YYYY-MM-DD | | | | low / medium / high |

## Login rate limiting (found in phase 1 security review, 2026-12-03)
- **Deliberate lockout:** anyone who guesses a login ID can lock that account for 1 minute with 8 wrong passwords.
- **Per-process limiter:** in-memory; needs Redis before running more than one instance.

## Credentials token after a later reset (Task 6, deferred)
- An older credentials token can still list a password that was superseded when the student was reset again later (the route only checks that the account still has mustChangePassword, not that the password matches). The sheet then shows an obsolete password. Fix idea: store a short hash/version of the password hash in the token and compare at download.

## Email sending (Task 7 security re-review, Low)
- Failed-send list shows raw SMTP error text (e.g. host:port) to College Admins; detail should be mapped through `mailErrorCategory` and kept in EmailLog only.
- A very large "send to selected" (thousands of students) can outlive the HTTP response; if the response is lost, the reset passwords are never seen. Recovery: reset again. Fix later by splitting reset and send, or capping userIds per send.
- Daily-cap query on EmailLog has no `(collegeId, createdAt)` index; add one if volume grows. Retry re-counts already-sent rows against the cap.

## Group results (parked minors, 2026-12-04)
- **Hand-typed `?dept=cse`:** filters correctly but the select shows "All" (its default does not match the `CSE` option case-insensitively). Cosmetic.
- **Trimming differs between matchers:** `assessmentsForCandidate` and `matchesAssignment` trim the student's value; `candidateWhere` and the removal count cannot. Only legacy untrimmed data is affected (uploads trim).
- **"Unranked attempts" card** on Results ignores the group filters (scope is still forced).
- **HR sees College Admin emails** on the Colleges page (accepted low, recorded in SECURITY_REVIEW).
- **Import rate limit:** HR hit "Too many imports" after 3 uploads during testing; expected from the in-memory limiter, wait or use another role.

## Offers (release 8, 2026-12-26)
- Extending an offer moves its last day, not the date printed in the letter. To change the letter, make a new version.
- Only the latest send-back reason of a version is kept.

## Joining (release 9, 2026-12-27)
- An accepted offer that HR changes and leaves as a draft keeps the joiner's documents, and nobody sees them, until it is sent or withdrawn.
- A task for "their manager" waits with that manager even if they have left, until the first day. HR sees it as late and can do it or give it to someone else.
- Someone who comes back keeps their old work email. If it now belongs to someone else, Joined refuses until HR changes it on the old record.
- My tasks shows everything in one list. With the tasks of 1,000 joiners given to one person the page is 3 MB (0.26 s).

## Openings (release 10, 2026-12-28)
- A draft job can't be deleted or closed, only opened first.
- Someone already turned down can't withdraw from their status page. HR can delete the application.
- After HR makes a new status link, sending the same form again shows the old link, which no longer works.
- A test of round 1 stays open for someone turned down after they were moved in, as in campus drives.
- Two people booking the same interviewer in the same second, one by hand and one through Google, could overlap.
- Comments on an account that is kept, and a retest given by HR, stay after the applications are deleted.
- Someone who withdrew and is moved in again keeps their earlier results and decisions.
- Release 10 only: the applicant list takes 5 to 6 s with 5,000 applicants. Fixed in release 11 (0.2 s).
- HR who referred someone is recognised by their employee record or a matching work email, and the person by account or email. A different email gets round it (release 11, REVIEW.md rulings).

## Leave (release 12)
- See specs/features/time-and-exit/REVIEW.md, "Left as they are".
- Undoing release 12's database change deletes all leave; it refuses while there is any.

## Probation and exit (release 13)
- See specs/features/time-and-exit/REVIEW.md, "Left as they are".
- Undoing release 13's database change is refused while there is an exit, a probation, an employee's letter or a template for one.
- Changing how someone leaves, or their last day, doesn't tell them: Axiom sends no email yet.

## Attendance (release 14)
- See specs/features/time-and-exit/REVIEW.md, "Left as they are".
- Not tried on a real phone, nor with a real device's file.
- Undoing release 14's database change is refused while there are marks or closed months.

## Rosters (release 15)
- Leave given back by a roster change isn't booked again when the day changes back.
- Six teams of 1,000 saved in the same moment would use up Postgres's room for locks.
- Undoing release 15's database change is refused while there are rosters, swaps or overtime answers.

## Field hiring (release 24)
- A recruiter could sign in as the person before they do, and give the consent for them. Logged. They can't sign the offer.
- After going back to release 22 and forward again, recruiters have to be made recruiters by hand and holds lifted.
- Undoing release 24's database change is refused once there are lists, mandates or recruiters.
- `RECRUITER` can't be taken out of the database's list of roles again; unused, it does no harm.

## Field hiring (release 25)
- Gone back to release 24, off-role people count as ours for leave and attendance until 25 is back (docs/DEPLOYMENT.md lists how to find them).
- The salary offered is recorded for offers in mandates only. Payroll doesn't read it yet.

## Field hiring (release 26, papers)
- Gone back to release 25, papers aren't deleted on their day, and those of someone who withdraws there wait for that day until 26 is back.
- Someone whose offer was already sent when papers are switched on can accept without a yes (DESIGN-PART-B rows 4 and 6).
- Changing an offer that was sent can put someone back at Selection form.
- One person with two accounts and one PAN: the second is stopped until HR lets the PAN card go with an exception, or the old papers are gone.
- Deleting a candidate deletes their papers, and the log only has the line about the candidate.
- PAN isn't compared with employees who came another way: Axiom doesn't hold theirs.

## The agent (release 30)
- Someone who took back their number after WhatsApp was opened may still get that one message.
- A manager writes to people who report to them from their own number, so those people see it.
- A number opens for the person's own manager only. While somebody else sends, they pick the person in WhatsApp.
- "This is wrong" takes all things of one kind in that message together, since they read alike.

## The employee timeline (release 31)
- Files HR adds aren't scanned for viruses; they are only ever downloaded.
- The two field hiring job roles come back after being deleted, the next time HR opens New mandate, Setup or Import.
- Gone back to release 30, field hiring is off until its old switch in Settings is on.

## Roles and users (release 33)
- Two admins who change the same user at the same time: the last one wins. Both are in the log. Roles are checked.
- A comment's label can show the title of a test that is out of the reader's reach.
- A made role with Offers at Manage can name any candidate by ID or email on the new-offer page.
## Apply, or leave a profile (release 35)
- Requests with nothing in them can use up a company's hourly limit, so nobody else can apply in that hour.
- Live has no company name yet, so the profile page is closed there until Settings has one.
