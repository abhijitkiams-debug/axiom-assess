# API_CONTRACTS.md

## Conventions
Same origin, cookie session (httpOnly JWT), JSON errors as `{ "error": string }`. Mutating API calls are same-origin checked. Most admin operations are Next.js server actions in `src/app/console/actions.ts`, not HTTP endpoints. Routes below are new or changed by assessment-operations; the attempt, export and ping routes are as before except where noted. Unauthenticated calls to admin-only routes get 401 from the middleware or 404 from the handler.

## Endpoints
### POST /api/auth/login (changed)
- Auth: none
- Request: `{ identifier: string (1-200), password: string (1-200) }`. The identifier is an email (contains `@`, lower-cased) or a login ID (upper-cased, spaces removed). Replaces the old `{ email, password }` body.
- Response: 200 with the session cookie and home path; 400 bad body; 401 uniform "wrong credentials"; 429 too many attempts (20 per IP and 8 per account per minute).
- Implemented in: src/app/api/auth/login/route.ts, src/lib/identifier.ts

### POST /api/credentials/download (new)
- Auth: Super Admin, College Admin (others 404)
- Request: JSON `{ token }`, the sealed credentials token from an import or reset. POST only so the token never appears in a URL.
- Response: 200 .xlsx `student-credentials.xlsx` (Name, Roll number, Login ID, Email, Temporary password); `no-store`.
- Errors: 410 token expired or invalid, or every student already changed their password; 413 body over 3 MB; 429 more than 5 downloads of one token; 404 wrong role.
- Implemented in: src/app/api/credentials/download/route.ts, src/lib/credentials.ts

### GET /api/templates/[kind] (new)
- Auth: `students.xlsx` Super Admin and College Admin; `questions.xlsx` Super Admin only
- Response: 200 .xlsx template with headers and one example row; 404 for an unknown kind or the wrong role.
- Implemented in: src/app/api/templates/[kind]/route.ts

### GET /api/export/assessment/[id] (changed)
- Adds subject columns and the combined score, and ranks by the FR-031a rule (IQ-only tests rank as before; a College Admin's Rank is within their college).
- Implemented in: src/app/api/export/assessment/[id]/route.ts

### Server actions (new, not HTTP routes)
Student upload and reset, credentials send and retry, test email, college contact, subject save, subject question upload, AI draft and save for subjects, AI and SMTP settings and connection tests, assessment save with `subjectMix` and `iqWeight`. All re-check role and college scope on the server. See `src/app/console/actions.ts`.

## Events / Webhooks / Jobs
None. Email is sent in process from the action (no queue); see TECH_DEBT.

## Change Rules
Breaking changes need a version bump or migration path and an ADR. The login body change is breaking for any external caller using `{ email }`.
