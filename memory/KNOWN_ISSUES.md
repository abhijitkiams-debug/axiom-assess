# Known issues

Bugs and limits that already exist, so they aren't mistaken for new
regressions. Remove an entry when it is fixed.

| # | Found | Area | Issue | Workaround | Severity |
|---|---|---|---|---|---|
| | YYYY-MM-DD | | | | low / medium / high |

## Sign-in (found in phase 2 Docker walk, pre-existing, open)
- **Redirect loop for deactivated or deleted users:** a still-valid session cookie for such a user loops `/console` <-> `/login` (ERR_TOO_MANY_REDIRECTS); access is still denied. Fix idea: clear the cookie through `/api/auth/logout?next=/login` when the JWT is valid but `getSession` returns null.
- **`/login` is statically prerendered:** `SHOW_DEMO_ACCOUNTS` has no effect in the Docker image. Fix idea: `export const dynamic = "force-dynamic"` on the login page.

## Login rate limiting (found in phase 1 security review, 2026-12-03)
- **Client IP trust:** login and attempt-start routes take the leftmost `X-Forwarded-For` value, which the client controls behind proxies that append. Behind such a proxy the per-IP limit can be bypassed. Fix depends on the host: use the right-most trusted-proxy entry or the platform's client-IP header.
- **No session revocation on password change:** a stolen session stays valid for up to 10 hours. Fix: `passwordChangedAt`/token version checked in `getSession`.
- **Deliberate lockout:** anyone who guesses a login ID can lock that account for 1 minute with 8 wrong passwords.
- **Per-process limiter:** in-memory; needs Redis before running more than one instance.

## Credentials token after a later reset (Task 6, deferred)
- An older credentials token can still list a password that was superseded when the student was reset again later (the route only checks that the account still has mustChangePassword, not that the password matches). The sheet then shows an obsolete password. Fix idea: store a short hash/version of the password hash in the token and compare at download.

## Email sending (Task 7 security re-review, Low)
- Failed-send list shows raw SMTP error text (e.g. host:port) to College Admins; detail should be mapped through `mailErrorCategory` and kept in EmailLog only.
- A very large "send to selected" (thousands of students) can outlive the HTTP response; if the response is lost, the reset passwords are never seen. Recovery: reset again. Fix later by splitting reset and send, or capping userIds per send.
- Daily-cap query on EmailLog has no `(collegeId, createdAt)` index; add one if volume grows. Retry re-counts already-sent rows against the cap.

## Subject scoring rules read live (Task 12, deferred)
- Subject marks (marksCorrect, marksWrong, passPercent) are read from the Subject row when an attempt is finalized. Editing them while a test is live scores candidates who submit before and after the edit differently. Fix idea: snapshot the rules into the attempt at start.
