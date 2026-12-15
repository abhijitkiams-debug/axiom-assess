# BUG REPORT

Status: Done (2026-12-15)

## 1. Summary
Two sign-in weaknesses from the phase 1 security review:
1. The per-IP rate limits read the leftmost `X-Forwarded-For` value, which the client controls, so they can be bypassed.
2. Changing or resetting a password does not end the user's other sessions; a stolen cookie keeps working for up to 10 hours.

## 2. Steps to Reproduce
1. Send repeated wrong-password POSTs to /api/auth/login, each with a different `X-Forwarded-For: <random>` header. The limit never trips.
2. Sign in on two browsers, change the password in one; the other stays signed in.

## 3. Expected vs Actual
- **Expected:** the limit counts the real client address; a password change or admin reset signs out every other session.
- **Actual:** as above.

## 4. Environment
Production on Railway (behind its proxy).

## 5. Impact and Severity
Medium (security).

## 6. Root Cause
1. Four places split `x-forwarded-for` and take element [0]: login, attempt start, pilot form, share page.
2. Sessions are stateless JWTs; `getSession` checks the user is active but not when the password last changed.

## 7. Fix
1. One `clientIp(headers)` helper in `src/lib`: Railway's `x-real-ip` if present, else the right-most `x-forwarded-for` entry (the one our proxy added), else "local". Used in all four places.
2. Add `User.passwordChangedAt DateTime?` (additive column). Set it on own change, admin reset, bulk reset and import resets. `getSession` rejects a token issued before it. The user who changes their own password gets a fresh session so they stay signed in.

Security review entry in docs/SECURITY_REVIEW.md.

## 8. Regression Test
- tests/regression/client-ip.test.ts: a spoofed leftmost value is ignored; `x-real-ip` wins.
- tests/regression/session-revoke.test.ts: a token issued before `passwordChangedAt` is rejected, one after is accepted.

## 9. Verification
typecheck, lint, build pass; `node --import tsx --test "tests/**/*.test.ts"` 364/364 (2026-12-15).
