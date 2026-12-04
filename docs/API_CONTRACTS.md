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

### POST /api/attempts/[id]/event (changed by proctoring gates)
- Auth: the candidate who owns the attempt (`ownAttempt`); 401 not signed in, 404 not theirs, 409 `{ error, status }` once the attempt has ended.
- Body: `{ type, message?, snapshot? }`. `type` must be a key of `EVENT_RULES` other than `IDENTITY` and `RESUMED`; it now also accepts `NOISE_SUSTAINED` and `FACE_DETECTION_UNAVAILABLE`. 400 "Invalid event" otherwise.
- Throttle: 40 events per attempt per minute, over which the route returns `{ ok: true, throttled: true }` and drops the event. `TAB_HIDDEN` skips the throttle so a tab switch is never dropped.
- Response (recorded event): `{ ignored: false, terminated: false, violations, integrity, tabSwitches, warning }`. For `TAB_HIDDEN`, `tabSwitches` is the attempt's `TAB_HIDDEN` count (1 or 2) and `warning` is the server-decided warning number (1 or 2) the client shows; for other types `tabSwitches` is absent and `warning` is null.
- The third recorded `TAB_HIDDEN` (or reaching the assessment's `maxViolations`) returns `{ ignored: false, terminated: true }` and ends the attempt as `TERMINATED`.
- De-bounced (same LOW/MEDIUM type within 10 s): `{ ignored: true, terminated: false }`, no row written, no tab warning shown.
- Once per attempt: a `FACE_DETECTION_UNAVAILABLE` for an attempt that already has one (for example after a page reload) returns `{ ignored: true, terminated: false }` and writes nothing.
- Implemented in: src/app/api/attempts/[id]/event/route.ts, src/lib/engine/attempt.ts (`logEvent`), src/lib/engine/config.ts (`EVENT_RULES`, `tabSwitchOutcome`)

## People feature (phase 2)
Role changes to the routes above: HR has the Super Admin's phase 1 access everywhere except settings, colleges and staff users. `POST /api/credentials/download` and `students.xlsx` allow Super Admin, HR and College Admin; `questions.xlsx` Super Admin and HR. `GET /api/export/assessment/[id]` allows Super Admin, HR and College Admin; every other role (including Interviewer and Viewer) gets 404 (was 403 before Task 10). Exports never contain comments, profiles or resumes.

### POST /api/me/resume (new)
- Auth: Candidate only (others 404).
- Request: `multipart/form-data` with one `file` field. `Content-Length` is required (411 without it); bodies over 5 MB + 64 KB are refused before reading.
- Checks: file 1 byte to 5 MB; type sniffed from content (`%PDF-` or a DOCX zip with `word/document.xml`, max 1,000 entries); the file name and client MIME are ignored. 5 uploads per 10 minutes per user (429).
- Response 200: `{ resume: { name, kind, size, uploadedAt }, suggestions?: Profile, note?: string }`, `no-store`. The file is stored (replacing any earlier one) before any extraction. With AI off `note` is "AI suggestions are off; fill in your profile below."; unreadable text or an AI failure gives a note, never an error. Suggestions are never saved by this route.
- Errors: 400 "Upload a PDF or Word (.docx) file." / "The file is too large. The limit is 5 MB."; 411; 429.
- Implemented in: src/app/api/me/resume/route.ts, src/lib/resume.ts, src/lib/resume-extract.ts (worker), src/lib/ai.ts

### GET /api/resume/[userId] (new)
- Auth: the owner, Super Admin, HR, and Interviewers or Viewers on a team assessment the candidate is assigned to or has an attempt on (the "full" candidate view). Everyone else, including College Admins and users who must change their password, gets 404. No resume is also 404.
- Response 200: the file with `content-type` from the stored kind, `content-disposition: attachment` (name re-sanitised), `cache-control: no-store`, `x-content-type-options: nosniff`, `content-security-policy: sandbox; default-src 'none'`. Audited as `resume.download` (ids only).
- Implemented in: src/app/api/resume/[userId]/route.ts, src/lib/access-server.ts (`loadCandidateView`)

### Server actions (new)
All re-check role (and team or college scope) on the server and write an audit entry with ids only.
- `src/app/console/people-actions.ts`:
  - Super Admin: `createStaffUser`, `changeStaffRole` / `changeStaffRoleForm`, `setUserActive`. Guards (`staffChangeAllowed`): no self-demote or self-deactivate, the last active Super Admin cannot be demoted or deactivated, candidates are not managed here, staff roles have no college, College Admins need an active college.
  - Super Admin and HR: `addTeamMember` / `addTeamMemberForm` (target must be an active Interviewer or Viewer), `removeTeamMember`.
  - Super Admin, HR, Interviewer, Viewer with the "full" view of the candidate: `addComment` (1-2,000 chars, optional `attemptId` that must belong to the candidate and, for team roles, to a team assessment; 30 per minute per user), `editComment` (author only, within 15 minutes), `deleteComment` (author within 15 minutes, or Super Admin and HR any time; soft delete).
- `src/app/me/profile/actions.ts`: `saveProfile` (Candidate; validated with `ProfileInput`).
- Errors use `{ error }`; an unknown or out-of-scope candidate or comment returns "not found", never a reason.

## Events / Webhooks / Jobs
None. Email is sent in process from the action (no queue); see TECH_DEBT.

## Change Rules
Breaking changes need a version bump or migration path and an ADR. The login body change is breaking for any external caller using `{ email }`.
