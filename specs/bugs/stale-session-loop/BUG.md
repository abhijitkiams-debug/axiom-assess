# BUG REPORT

Status: Done (2026-12-15)

## 1. Summary
A deactivated or deleted user whose session cookie is still valid gets ERR_TOO_MANY_REDIRECTS instead of the login page.

## 2. Steps to Reproduce
1. Sign in as a staff user.
2. In another browser, the Super Admin deactivates that user.
3. The first user opens any /console page.

## 3. Expected vs Actual
- **Expected:** the session ends and the login page shows.
- **Actual:** /console -> /login -> /console ... until the browser gives up. Access is still denied.

## 4. Environment
All environments.

## 5. Impact and Severity
Low. Security holds; the user sees a broken page instead of a sign-in screen.

## 6. Root Cause
`src/middleware.ts` only checks the JWT signature, so on /login it sends a still-signed cookie to the user's home page. `requireRole` in `src/lib/auth.ts` re-checks the database, finds the user inactive or gone, and redirects to /login. Each side trusts a different source.

## 7. Fix
When `requireRole` finds a cookie but no valid user, redirect to `/api/auth/logout` (made to accept GET as well as POST), which clears the cookie and lands on /login.

## 8. Regression Test
tests/regression/stale-session-loop.test.ts: the redirect target for "cookie present, user inactive" is the logout route, not /login.

## 9. Verification
typecheck, lint, build pass; `node --import tsx --test "tests/**/*.test.ts"` 364/364 (2026-12-15).
