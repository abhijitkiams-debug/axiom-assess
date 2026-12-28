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
- **ILIKE wildcards:** branch/batch matching uses Prisma `equals` with `mode: "insensitive"`, which runs as `ILIKE` without escaping, so `_` and `%` in a branch or batch value act as wildcards (`CSE_AI` also matches `CSE-AI`; `?dept=%` matches any non-empty branch). College stays exact, so nothing leaks across colleges. Fix if real names use them: escape before matching or compare on `lower()`.
- **Hand-typed `?dept=cse`:** filters correctly but the select shows "All" (its default does not match the `CSE` option case-insensitively). Cosmetic.
- **Trimming differs between matchers:** `assessmentsForCandidate` and `matchesAssignment` trim the student's value; `candidateWhere` and the removal count cannot. Only legacy untrimmed data is affected (uploads trim).
- **"Unranked attempts" card** on Results ignores the group filters (scope is still forced).
- **HR sees College Admin emails** on the Colleges page (accepted low, recorded in SECURITY_REVIEW).
- **Import rate limit:** HR hit "Too many imports" after 3 uploads during testing; expected from the in-memory limiter, wait or use another role.

## Offers (release 8, 2026-12-26)
- The Rounds table on a drive page is wider than a phone (585 px at 375). Older than offers.
- Extending an offer moves its last day, not the date printed in the letter. To change the letter, make a new version.
- Only the latest send-back reason of a version is kept.

## Joining (release 9, 2026-12-27)
- An accepted offer that HR changes and leaves as a draft keeps the joiner's documents, and nobody sees them, until it is sent or withdrawn.
- A task for "their manager" waits with that manager even if they have left, until the first day. HR sees it as late and can do it or give it to someone else.
- Someone who comes back keeps their old work email. If it now belongs to someone else, Joined refuses until HR changes it on the old record.
- My tasks shows everything in one list. With the tasks of 1,000 joiners given to one person the page is 3 MB (0.26 s).
