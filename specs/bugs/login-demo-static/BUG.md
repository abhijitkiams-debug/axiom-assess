# BUG REPORT

Status: Done (2026-12-15)

## 1. Summary
`SHOW_DEMO_ACCOUNTS=1` has no effect in the built app: the login page never lists the demo accounts.

## 2. Steps to Reproduce
Set `SHOW_DEMO_ACCOUNTS=1` on the container, open /login.

## 3. Expected vs Actual
- **Expected:** the demo accounts list shows.
- **Actual:** it never shows in a production build.

## 4. Environment
Docker image and Railway (production builds).

## 5. Impact and Severity
Low. Demo and pilot sessions only.

## 6. Root Cause
`src/app/login/page.tsx` reads the variable at render time, but Next.js prerenders the page at build time, when the variable is not set.

## 7. Fix
`export const dynamic = "force-dynamic"` on the login page so the variable is read per request.

## 8. Regression Test
tests/regression/login-dynamic.test.ts: the login page module exports `dynamic = "force-dynamic"`.

## 9. Verification
typecheck, lint, build pass; `node --import tsx --test "tests/**/*.test.ts"` 364/364 (2026-12-15).
