# BUG REPORT

Status: Done (2026-12-04)
<!-- "Status: Approved" only after the human approves the fix scope. -->

## 1. Summary
"Sign out" on the live site ends on a broken page instead of the login page.

## 2. Steps to Reproduce
1. Sign in on https://axiom-assess-production.up.railway.app.
2. Press "Sign out" (candidate header or staff sidebar).

## 3. Expected vs Actual
- **Expected:** the login page of the same site.
- **Actual:** the browser is sent to `https://localhost:3100/login`, which does not load.

   `curl -X POST …/api/auth/logout` returns `303` with `location: https://localhost:3100/login`. The session is ended before that.

## 4. Environment
Production on Railway, behind its proxy. Local Docker works only because there the internal and public addresses match.

## 5. Impact and Severity
- **Severity:** Medium.
- **Impact:** every user, on every sign-out.
- **What still works:** the session ends correctly, so security is fine.

## 6. Root Cause
`src/app/api/auth/logout/route.ts` builds the redirect from `req.url`. Behind Railway's proxy, `req.url` is the container's own address (`localhost:3100`), not the public domain.

The middleware redirects are fine. Live `/me` without a session returns `location: /login?next=%2Fme`.

## 7. Fix
Answer with a relative `Location: /login` (303). The browser resolves it against the site the user is on, so it works on any domain, proxy or port.

This is a one-line change in the logout route.

## 8. Regression Test
`tests/regression/logout-redirect.test.ts` reads the route source and asserts two things:
- the redirect does not use `req.url`;
- the `Location` is the relative `/login`.

It fails before the fix and passes after. The route itself needs a Next request context to run, so the test checks the source.

## 9. Verification
- Done: regression test failed before the fix (0 pass, 1 fail) and passes after. `npm test` 238/238, typecheck, lint and build clean. On the built app, `POST /api/auth/logout` returns `303`, `location: /login` and `set-cookie: iqp_session=; Expires=1970`, so the session is still cleared.
- Live (commit 91ecd2f, Railway deployment 59647024): `POST /api/auth/logout` returns `303`, `location: /login` and clears `iqp_session`. Not checked: the click-through in a signed-in browser.
- `npm test`, typecheck, lint and build.
- After deploy: `curl -X POST …/api/auth/logout` shows `location: /login`, and signing out in a browser lands on the login page.
