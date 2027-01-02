# SECURITY_REVIEW.md

Findings from security reviews. Confirmed issues are separated from
suspected ones; hypothetical issues are never reported as confirmed.

| # | Date | Severity | Status | Area / file | Finding | Evidence | Recommended fix |
|---|---|---|---|---|---|---|---|
| | YYYY-MM-DD | Critical / High / Medium / Low | Confirmed / Suspected / Fixed | | | | |

## 2026-12-03 — Login by email or login ID (Task 2)

Change: `POST /api/auth/login` takes `{ identifier, password }`; `parseIdentifier` (src/lib/identifier.ts) maps it to an email (lower-case) or a login ID (upper-case, spaces removed) and looks up the user by that unique field.

| Threat | Mitigation |
|---|---|
| Account enumeration | Unknown user, wrong password and inactive user return the same 401 "Incorrect login or password."; bcrypt compare always runs against a dummy hash for unknown users. |
| Rate-limit bypass via case/spacing (`nit-1`, `NIT - 1`) | Per-account limit is keyed on the normalised identifier (`login:<email or LOGINID>`); per-IP limit unchanged. |
| Lookup injection | Body validated with Zod (1-200 chars); Prisma parameterises; only `email` or `loginId` can be the where-key. |
| Session compatibility | `loginId` is optional in `SessionUser` and the JWT; tokens issued before this change verify unchanged (loginId read as null). No forced logout. |
| Exposure | Login ID is not a secret; JWT carries only loginId alongside the existing claims. |

Review round 1 fixes (same day):
- M1: IP bucket `login-ip:<ip>` and account bucket `login-acct:<u:id|n:identifier>` are separate namespaces, so an IP-shaped identifier cannot fill a victim IP's bucket.
- L1: user is looked up first; email and login ID of one account share one bucket (8/min). Unknown identifiers get their own bucket with the same limit, so a 429 reveals nothing.
- M2 (partial): the account bucket is checked before the password compare but incremented only on failure, so successful logins are not counted; bcrypt still always runs. Residual: an attacker who guesses a login ID can still lock that account for up to a minute with 8 bad attempts (needs per-IP+account keying or lockout policy; parked).
- P2: ratelimit.ts sweeps expired buckets on write once the map exceeds 5000 entries, and drops a stale bucket on read.
- L2: `makeLoginId` rejects "@" (it would be parsed as an email at sign-in); backfill falls back to `<CODE|NA>-<id8>`.
Not addressed (parked by controller): X-Forwarded-For trust, session revocation on password change.

Review round 2 fix:
- Race: the account attempt is now counted with `rateLimit` before the bcrypt compare (so a burst of parallel requests cannot all pass a peek), and refunded with `rateLimitRefund` on successful login. `rateLimitOpen` removed. Success still does not consume the budget.
Accepted Low: (a) the shared account bucket lets an attacker infer that an email and a login ID belong to the same account (429 on one after failures on the other); (b) the expired-bucket sweep is O(n) per write above 5000 buckets.

Status: Fixed; pending controller re-review.

## 2026-12-03 — Encrypted settings store (Task 3)

Change: `src/lib/secrets.ts` (`seal`/`open`/`redact`), `src/lib/settings.ts`, Settings cards for Email (SMTP) and AI provider, `baseUrl` on the platform card.

| Threat | Mitigation |
|---|---|
| Secrets (SMTP password, AI API key) readable from a DB dump/backup | Stored as sealed tokens: AES-256-GCM (Node `crypto`), random 96-bit IV per seal, version byte as AAD. Only the secret field is encrypted; host/user/model stay plain. |
| Key handling | 32-byte key = HKDF-SHA256 of `SETTINGS_KEY` (env). If unset, HKDF of `AUTH_SECRET` with a different info label, and one console warning. No key in code or DB. Rotating the key makes stored secrets unreadable (re-enter them); no re-encryption tooling yet. |
| Token tampering / replay | GCM tag covers payload; expiry (`exp`) and actor binding (`aid`) live inside the authenticated payload; `open` rejects expired, mismatched-actor and unknown-version tokens with generic errors. Intended for Task 6's 1-hour credentials token. |
| Leaking secrets to the browser/logs | Pages receive only `redact()` output ("••••" + last 4) as a placeholder; secret inputs are never pre-filled. Audit meta carries `passwordChanged` / `apiKeyChanged` booleans, never values. Blank field keeps the stored secret. |
| Unauthorised change | All three save actions require `SUPER_ADMIN` server-side; inputs Zod-validated (SMTP port/security/from address, provider enum, http(s) URLs). |
Residual: last-4 of the secret is shown to super admins (acceptable per design); `getEmailSettings`/`getAiSettings` return plaintext, so callers must never pass them to client components or logs.

Fix round 1 (same day):
- Undecryptable secret no longer 500s: `load()` drops the secret, returns `secretUnreadable: true` and logs one warning (no token/key material); the page tells the admin to re-enter it.
- M1: changing SMTP host/port/security/user or AI provider/baseUrl with a blank secret is rejected ("Re-enter the password/API key when changing the server."), so the stored secret cannot be redirected to another server.
- M3: `seal`/`open` take a required `purpose` that is part of the GCM AAD ("settings:email.smtp", "settings:ai.provider"; Task 6 uses "credentials"); mismatch gives the generic "Invalid token".
- L1: redaction shows the last 4 characters only for secrets of 16+ chars; shorter ones show "••••".
- L2: SETTINGS_KEY shorter than 32 chars throws. L3: AI baseUrl is validated as http(s) for every provider when non-empty. L4: SMTP security "none" rejected when a password is set or kept.
- Recommendation: set SETTINGS_KEY explicitly. Without it the key derives from AUTH_SECRET, and rotating AUTH_SECRET makes stored secrets unreadable (re-enter them).
- Parked by controller: `import "server-only"` on settings.ts (breaks node:test; re-raise at final review), clearing a stored secret, raw Zod error text in the UI, concurrent-save read-modify-write.

Status: fixed; pending controller re-review.

## 2026-12-03 — Student import and credentials token (Task 6)

Change: `importStudents` (replaces `importCandidates`), `POST /api/credentials/download`, `validateStudentRows` / `generatePassword` in `src/lib/students.ts`.

| Threat | Mitigation |
|---|---|
| Temporary passwords leaking via URL, logs or Referer | The sealed token (`seal(..., "credentials", { ttlSec: 3600, actorId })`) is sent only in a POST JSON body, never in a URL or query string. The route and action never log the payload or any password; the audit log holds only counts and the token's IV (hex) as the download counter key. |
| Token reuse or theft | AES-256-GCM with purpose AAD, 1 h expiry and actor binding inside the authenticated payload. Downloads are capped at 5 per token (counted in `AuditLog`, keyed on the token's decoded IV; see Fix round 1). `open()` errors return one generic message: "This link has expired. Upload again to get new credentials." |
| Stale or out-of-scope accounts | On every download the route re-checks the actor's college scope (College Admin: own college only) and `mustChangePassword = true`; students who already changed their password are left out. |
| Weak or mangled passwords | Generated server-side with `crypto.randomInt`, 10 chars from a 56-char alphabet, no `-`/`_` (the sheet formula-injection guard would rewrite a leading `-`). A `password` column in the sheet is ignored: every new or reset account gets a generated password and `mustChangePassword = true`. |
| Login ID spoofing | Login IDs are only ever built by `makeLoginId` from college code + roll number (never read from the sheet); anything containing `@` rejects the row. |
| Cross-college writes | College Admin rows always use the admin's own college and the code column is ignored; only that college is loaded, so other colleges' codes and students are never visible. Existing-student lookup is limited to the allowed colleges. Email already used by another account rejects the row. |
| Zip bombs / oversize uploads | Uploads go through `readSheet` (5 MB, unpacked-size guard, 5000-row cap). |
Residual: the sealed token carries all passwords in the browser for up to 1 h (up to 5000 rows, large but sent only to the uploader). If SETTINGS_KEY/AUTH_SECRET rotates, outstanding tokens stop working. Review with `ecc:security-reviewer` still pending (controller).

Fix round 1 (Task 6 security review, "fix before ship"). The reviewer's draft text was not available to me; this entry is written from the findings list.
- H1: college codes must match `^[A-Z0-9]{2,12}$` (no hyphen) when created or edited, so `NIT` + `K-101` and `NIT-K` + `101` can no longer both produce `NIT-K-101`. Seed codes (NIT, WCAS, RVU) pass. Existing colleges with a hyphen are not migrated. A loginId/email unique violation (P2002) at write time now rejects only that row ("This login ID or email is already in use.").
- M1: passwords are hashed before any write; each batch is a transaction with a row-by-row fallback, and the credentials token is built only from rows actually committed, so a failing batch cannot lose passwords for committed rows.
- M2: `importStudents` is limited to 3 per 10 minutes per actor (`import:u:<id>`), one in flight per actor (in-memory Set, per process), bcrypt in sequential chunks of 25. 5,000-row cap kept.
- L1/L2: the download counter is keyed on the token's decoded 12-byte IV, so re-spelling the token (padding, whitespace) cannot reset it. The audit row is inserted first and then counted (more than 5 rows rejects), so concurrent requests cannot exceed the cap; the row is written directly, so an audit failure fails the route closed. The audit row holds the IV hex only, never the token or a password.
- L3: for College Admins an email collision reads "This email can't be used." (no oracle on other colleges' accounts); HR keeps the specific message.
- L5: the download route rejects bodies over 3 MB (content-length, then read length). Server-action body limit raised to 6 MB so oversize uploads reach the friendly 5 MB message.
- Email lookups are case-insensitive; emails are stored lower-case.
Deferred: see memory/KNOWN_ISSUES.md (older token can list obsolete passwords).

## 2026-12-03 — Email sending and credentials delivery (Task 7)

Change: `src/lib/mail.ts` (nodemailer, `sendBatch`), `src/lib/credentials.ts` (shared token checks), actions `sendCredentials` / `retryCredentials` / `sendTestEmail`, contact fields on `saveCollege`, Mailpit under compose profile `dev`.

| Threat | Mitigation |
|---|---|
| Passwords in DB, logs, AuditLog or EmailLog (BR-004) | EmailLog stores recipient, kind, subject, status, error, ids and batchKey only: never a body or password. Audit meta holds counts and the batch key (token IV hex). Send errors are truncated to 300 chars and nothing logs the payload. |
| Recipient spoofing | Student addresses are re-read from the DB at send time and the college address comes from the College record; nothing recipient-related comes from the client or the token. |
| Cross-college sending | College Admin scope is applied on both paths: the token path re-runs `liveCredentials` (scope + `mustChangePassword`), the `userIds` path queries with the admin's college. HR may send to any college. |
| Header injection / HTML injection | CR/LF stripped from subject, names, from-name and recipients; names are HTML-escaped in the html body. |
| Token handling | Same helper as the download route (`openCredentials`/`liveCredentials`): token only in the action argument (POST body), generic expiry message, students who already changed their password are left out. |
| Surprise password reset (FR-013) | The `userIds` path resets passwords, only after SMTP is confirmed usable (unreadable secret or missing settings give a clear error and reset nothing), and the UI requires an explicit confirm. Reset chunks that fail are neither changed nor emailed. |
| Abuse / mail flood | 5 sends per 10 min per actor (`mail:u:<id>`), one send in flight per actor, 5,000 recipient cap, batches of 20, 20 s per-message timeout. |
| Retry duplicates | `batchKey` = token IV; recipients already `sent` for a batch are skipped. |
Residual: the in-flight guard and rate limit are per process. Mail sent to colleges carries plain passwords in an .xlsx attachment by design (FR-012). AC-004/005/006 not run yet (Task 13). Plain SMTP with security "none" is allowed only without a password (settings rule). College Admins cannot edit their own contact yet (saveCollege is HR-only).

Fix round 1 (Task 7 security review, "fix before ship"). Written from the reviewer's findings list; the draft text itself was not available to me.
- M1 (reset-then-send lockout): the `userIds` path now runs `transport.verify()` before any reset (failure shown as a generic category, "Nothing was reset"); resets only students who can receive the credentials (with the college not emailed: students with an email; with the college emailed: the college must have a placement contact, else an error before any reset); skips students with an IN_PROGRESS attempt (L6) and reports them; wraps delivery in try/catch so the fresh token is always returned, and the panel offers "Download credentials" so passwords can always be recovered.
- M2 (bulk-mailer abuse by a College Admin): a daily cap of 6,000 recipients per college, counted from EmailLog rows of the last 24 h (so it holds across processes), checked before any reset and before sending. Student names containing "://" or "www." are rejected at import and skipped at send time, so the platform cannot be used to mail links under a student's name.
- M3: Mailpit UI bound to `127.0.0.1:8025`; the 1025 host mapping is gone (the app reaches `mailpit:1025` on the compose network).
- L1: `retryCredentials` accepts a token only. L2: every recipient passes a strict single-address check (`isValidRecipient`) inside `sendBatch`; failures are listed and logged. L3: the college-mail dedupe key includes collegeId, so two colleges sharing one contact don't skip each other; the timeout-duplicate edge is accepted (`shortcut:` comment in mail.ts). L4: `sendTestEmail` and the verify failure return a generic category (connect / auth / TLS / other); detail stays in EmailLog. L5: the `send-credentials` audit meta carries the reset user ids (ids only). L6: see M1. L7: nodemailer moved to `dependencies`; Mailpit image pinned to `v1.21.8`.
- Also: rate limit is counted after the SMTP config check; the transport is built once per send; backslashes and quotes are stripped from the from-name; the student email's test name only considers assignments whose department and batch match the student; FR-011 College Admins edit their own placement contact through `saveMyCollegeContact` (college from the session only, email validated, audited); the credentials sheets (download and college email) gain a Roll number column.
Residual: in-flight guard and rate limit are per process (the daily cap is DB-backed); plain-text passwords in the college .xlsx are by design (FR-012); the daily-cap query filters EmailLog by collegeId and createdAt without an index (no schema change made).

## 2026-12-03 — People (phase 2): permission model, resumes, comments (Task 10)

Scope: specs/features/people. Decisions: docs/decisions/ADR-003-role-and-team-access.md, ADR-004-resume-storage-and-parsing.md. The final whole-branch code and security review is pending and will be recorded in specs/features/people/REVIEW.md; this entry records the design-level threats and what was verified on a fresh Docker stack.

### Permission model change (ADR-003)
New roles HR, INTERVIEWER, VIEWER. All checks are server-side in `src/lib/access.ts` (pure rules) and `src/lib/access-server.ts` (DB lookups); middleware only lets the five console roles into `/console` as a coarse gate.

| Threat | Mitigation |
|---|---|
| HR reaching platform control (SMTP and AI keys, colleges, staff) | `/console/settings`, `/console/colleges`, `/console/admins` and their actions require SUPER_ADMIN; HR gets 404. Verified in the browser walk. |
| Team role seeing other assessments or candidates | `isTeamMember` / `teamAssessmentIds` on every page and action; `loadCandidateView` returns "full" for a team role only when the candidate is assigned to (college/department/batch match) or has an attempt on one of the user's team assessments. Anything else is 404. |
| Team role reading question text, proctor snapshots, identity photos or exporting | Team roles get a separate read-only assessment view and an attempt view with scores only (no answer review, no events, no images); question, subject, analytics, monitor, violations pages and the export route return 404. Verified: no `<img>` and no mutating button on the team attempt page. |
| Stale access after removal or deactivation | `getSession` re-reads role and `active` from the DB on every request, and the team check is a live query, so removal applies on the next request (AC-004, verified). The JWT role in middleware can be stale for up to 10 h but is never the only check. |
| Privilege escalation through staff management | `staffChangeAllowed`: no self-demote or self-deactivate, the last active Super Admin cannot be demoted or deactivated, candidates can't be managed from the staff page. Staff roles carry no college. |
| Comment visibility (FR-016) | Comments load only for the "full" view (Super Admin, HR, team). Verified on the running stack: no comment text on the College Admin's candidate and attempt pages, the candidate's `/me` pages, or the CSV export. Edit and delete re-check visibility and the 15-minute author window on the server (`canEditComment`, `canDeleteComment`); client ids are never trusted. |
| Audit hygiene (BR-006) | `staff.*`, `team.*`, `profile.save`, `resume.upload`, `resume.download`, `comment.*` audit entries hold ids, roles, kind and size only. Verified in the Docker walk: no comment, profile or resume text in `AuditLog.meta`. |

### Resume handling (ADR-004)
| Threat | Mitigation |
|---|---|
| Disguised or malicious file type | Type sniffed from content only: `%PDF-` magic, or a zip with `word/document.xml`. File name and client MIME ignored. A text file named `.pdf` is refused (verified). |
| Oversized upload / memory | `Content-Length` required and checked (5 MB + 64 KB multipart overhead) before the body is read; file size checked again (5 MB, verified 400 over the server API, the UI also blocks it). |
| Zip bomb (DOCX) | At most 1,000 zip entries; `document.xml` inflation refused on its declared size over 10 MB and again on the bytes actually produced (headers can lie). |
| ReDoS in DOCX text extraction | One linear regex whose quantifiers all stop at `<`; output capped at 2x 20,000 chars, then trimmed to 20,000. |
| Hostile PDF stalling the server | Extraction runs in a `worker_threads` worker (`src/lib/resume-worker.mjs`) with a 256 MB old-generation cap and a 20 s hard timeout (terminated on expiry); pdf.js itself also has a 15 s timeout. Logs carry only the failure class, never file content. Verified in the container: Node 22.23.5 runs the worker (type stripping needs >= 22.18), and text extraction from a PDF and a DOCX works with `unpdf` loaded from node_modules. |
| Stored XSS / content sniffing on download | Served only by `GET /api/resume/[userId]` with `content-disposition: attachment`, a re-sanitised filename, `nosniff`, `no-store` and `content-security-policy: sandbox; default-src 'none'` (headers verified on the running stack). Never a public URL. |
| Unauthorised download | Same "full" candidate view as the profile, or the owner. College Admins, other students and non-team staff get 404 (verified). |
| Upload abuse | 5 uploads per 10 minutes per candidate (429 verified); one resume per candidate, replaced on upload (last write wins). |
Residual (known, deferred; see specs/features/people/REVIEW.md): worker memory is not fully bounded (the transferred ArrayBuffer is outside the heap cap) and there is no global worker concurrency cap; with a slow AI provider an upload can take about 140 s end to end.

### Prompt injection (BR-005)
Resume text is untrusted. It goes only in the user message, between `<resume>` delimiters; any `<resume` or `</resume` inside the text is neutralised (`<` replaced) so it cannot close the delimiter early. The system prompt tells the model to treat the resume as data and ignore instructions in it. The model's output is parsed as JSON and validated field by field against `ProfileInput` (http(s) links only, length and count caps); invalid items are dropped. Suggestions are returned to the candidate only and saved only when the candidate submits the profile form. Resume text is never logged or audited. Not exercised against a live model in this task (no AI key configured; AC-005 NOT VERIFIED); covered by unit tests in tests/unit/suggest-profile.test.ts.

### Dependency review: `unpdf` 2.2.3
- Purpose: PDF text extraction (ADR-004). DOCX uses the existing `jszip`.
- Licence: MIT. It bundles a serverless build of Mozilla PDF.js (Apache-2.0). `pdfjs-dist` and `@napi-rs/canvas` are optional peers and are not installed.
- Maintenance: unjs project (github.com/unjs/unpdf), single maintainer listed on npm; releases 2.1.0 (2026-10-30) through 2.2.3 (2026-11-26), so actively maintained. No runtime dependencies.
- Vulnerabilities: `npm audit` (2026-12-03) lists nothing for `unpdf`. The project total is 13 (3 moderate, 9 high, 1 critical) in next, zod, prisma/@prisma/config (effect, deepmerge-ts), eslint-config-next (glob, minimatch), postcss, exceljs (uuid). The same 13 are reported for the pre-feature lockfile (HEAD), so none were introduced by this feature. Fixing them needs breaking upgrades (Next 15+, zod 4); tracked separately.
- Runtime note: PDF.js does not execute embedded scripts; resource limits are ours (worker, timeouts above).

### Findings from the Docker walk (Task 10)
| # | Severity | Status | Area | Finding |
|---|---|---|---|---|
| P2-1 | Low | Fixed | `GET /api/export/assessment/[id]` | Returned 403 to Interviewer and Viewer; the spec requires 404 for unauthorised routes. Now 404 (verified on a rebuilt container). |
| P2-2 | Low | Open (pre-existing, phase 1) | `src/lib/auth.ts` `requireRole`, middleware | A signed session for a user that is deactivated or no longer exists loops `/console` -> `/login` -> `/console` (browser shows ERR_TOO_MANY_REDIRECTS). Access is still denied; it is a usability defect. Fix: clear the cookie when `getSession` finds no active user. |

## 2026-12-04 — Production deploy (specs/features/production-deploy)

| Risk | Handling |
|---|---|
| Known demo passwords on a live site | `SEED_DEMO=0` (set by docker-compose.prod.yml) skips all demo users; the only account is the bootstrap Super Admin from env, forced to change its password at first sign-in, created only when the database has no users. |
| Public default `AUTH_SECRET`, empty `SETTINGS_KEY`, DB password `iq` | The production override requires all three (compose refuses to start without them). |
| Plain HTTP (camera/mic blocked, cookies sniffable) | Caddy terminates TLS; `COOKIE_SECURE=true`; app and DB publish no host ports. |
| Spoofed `X-Forwarded-For` defeating the login rate limit | Caddy replaces client-sent forwarding headers, so the first entry is the real client IP (production only). |
| Bootstrap password exposure | Never logged; remains in container env until removed from `.env` (accepted, one-use). |

Status: Reviewed; DB-level verification pending (Docker unavailable).

## 2026-12-04 — Group targeting and group results (specs/features/group-results)

Change: (1) HR role boundary: HR may create and edit colleges (`saveCollege` is now `hiringOnly`); deactivating stays Super Admin only (`toggleCollege` is `superOnly`; no Deactivate button for HR). HR now also sees the Colleges page, including College Admin emails listed per college. (2) College Admin scope is enforced on the server for the new group inputs: `saveAssessment`, `importStudents`, Results, export and Analytics.

| Threat | Mitigation | Verified by |
|---|---|---|
| HR deactivates a college (cuts its students off) | `toggleCollege` stays `superOnly`; button hidden for HR | TESTS.md AC-002b (HR created/edited XYZ and ABC, no Deactivate button; audit rows by HR) |
| College Admin creates/edits colleges | `saveCollege` refuses non-hiring roles; "+ Add college" only rendered for Super Admin/HR | TESTS.md AC-002e and AC-007 (no "+ Add college" for admin@nit.test); code review final-review.md |
| College Admin targets other colleges via forged `colleges` | `saveAssessment` ignores posted `colleges` for a College Admin and uses `u.collegeId`; reads, removal count and `deleteMany` limited to own rows | TESTS.md AC-007 (forged XYZ/WCAS saved a single NIT row) |
| College Admin uploads into another college via forged `collegeId` | `runImport` takes `u.collegeId` for a College Admin, never the form value; Super Admin/HR must name an active college | TESTS.md AC-002e (forged XYZ id ignored) and §3 "Forged/inactive collegeId" |
| College Admin reads other colleges via `?college=` | `parseGroupFilter(..., scope)`: forced scope wins on Results, export and Analytics | TESTS.md AC-007 (24 NIT-only rows on all three; AC002 page/export 404) |
| Forged branch/batch values on save | Rows re-derived from stored options (`collegeGroups` + `expandGroups`); unknown values rejected | TESTS.md AC-002 and AC-007 (MECH/1999/BBA rejected) |
| Oversized or junk group values on upload | Branch/batch trimmed, capped at 60 chars, rejected per row otherwise; stored in the existing spelling | tests/unit/students.test.ts; TESTS.md §3 (`cse` stored as `CSE`) |
| Malformed query params cause errors (BR-005) | Repeated params take the first value (`firstParam`); unknown values match nothing | tests/unit/groups.test.ts "parseGroupFilter: repeated params…"; TESTS.md "Fix wave" |
| Case-mismatched branch/batch silently excludes students | Candidate ↔ assignment/filter matching compares branch/batch without case everywhere (`assessmentsForCandidate`, `candidateWhere`, removal count, `matchesAssignment`) | tests/unit/groups.test.ts, tests/unit/access.test.ts; TESTS.md "Fix wave" |

Accepted Low: HR sees College Admin emails on the Colleges page (HR cannot open staff users elsewhere); low sensitivity, recorded here per review M9. Team roles (Interviewer/Viewer) may filter their team assessment's Results by any college; they already saw all rows (BR-003).

Status: Reviewed (final-review.md, no Critical); I1/I2 fixed in the fix wave.

## 2026-12-04 — Proctoring gates (specs/features/proctoring-gates)

Change: new event types `NOISE_SUSTAINED` and `FACE_DETECTION_UNAVAILABLE`; tab-switch limit (third `TAB_HIDDEN` terminates); `TAB_HIDDEN` exempt from the event throttle.

| Threat | Mitigation |
|---|---|
| Client forges or suppresses the tab count | The server owns the count (rows of `TAB_HIDDEN` for the attempt, counted in the `logEvent` transaction) and the termination; the client only shows the `warning` the server returns. A client that never posts `TAB_HIDDEN` avoids the limit, as with every browser-side signal today; staff still see integrity data. |
| Flooding via the throttle exemption | Only `TAB_HIDDEN` is exempt. `ownAttempt` still applies, the 10 s de-bounce means at most one row per 10 s, and the third row ends the sender's own attempt. A forged `TAB_HIDDEN` can only hurt the candidate who sends it. |
| Unknown event types | Body type still validated against `EVENT_RULES` (Zod refine); the two new keys are the only additions. |
| Audio privacy | No audio leaves the browser: the audio loop measures an RMS level and posts only the event type and a short message. Snapshots are the existing webcam stills. |

Accepted Low (deferred): a throttled request is parsed before it is dropped (the body read happens before the rate-limit check); concurrent posts from two server processes could under-count a switch by one (the next switch catches it, `>=`).

Status: Reviewed in Tasks 1-3; no Critical or Important findings.

## 2026-12-03 — Phase 1 summary and operator notes (Task 13a)

Per-task reviews are listed above and in specs/features/assessment-operations/REVIEW.md. The final whole-branch security review is pending.
- Confirmed and fixed during phase 1: login rate-limit key collision and lockout (T2); endpoint-change secret exfiltration, key-change lockout, purpose binding (T3); zip-bomb memory exhaustion in the .xlsx reader (T5); cross-college login ID collision, partial-import credential loss, bcrypt CPU DoS (T6); reset-then-send lockout, college bulk-mail abuse, Mailpit exposure (T7).
- Open, parked (see memory/KNOWN_ISSUES.md): X-Forwarded-For trusted as sent; no session revocation on password change (JWT valid up to 10 h); per-process rate limits and in-flight guards; stale credentials token can list a superseded password; raw SMTP error text shown to College Admins; no EmailLog `(collegeId, createdAt)` index; subject marks read live at finalize.
- Operator risk: docker-compose ships a publicly known default `AUTH_SECRET` (and an empty `SETTINGS_KEY`). With the default, anyone can forge a session, and saved SMTP and AI secrets are decryptable by anyone who knows the key. Operators must set their own `AUTH_SECRET` and `SETTINGS_KEY` before real use (README). Changing `SETTINGS_KEY` later makes saved secrets unreadable.
- Not yet verified in a running stack: AC-004, AC-005, AC-006 (send and no-plain-password checks) are pending browser/docker verification.

## data-cleanup (2026-12-05)
- Permanent deletes (assessment, candidate) and proctoring purge are Super Admin only, checked on the server with `requireRole("SUPER_ADMIN")` in every action; the UI hides the controls from other roles (verified: HR gets 404 on Settings and no Delete card).
- Deletes need the exact assessment name or login ID typed (checked on the server), and are refused while a test is in progress.
- Audit rows record ids and counts only, no names or emails.
- The daily purge runs inside the web process (no new endpoint, nothing callable from outside).
- Risk accepted by the owner: deletes are permanent (no undo); a deleted certificate's verify link shows "not found".

## dsa-lld (2026-12-07)
- Variant is decided only on the server; no request field carries it. Candidates cannot see or change it before the paper.
- Answers are accepted only for questions on the candidate's own paper; keys frozen on the paper; DSA questions are never shown in candidate review.
- Named-candidate actions require HR or Super Admin and are audited. Lookup is by exact login ID or email among candidates; no enumeration beyond "no candidate with …".
- Login hook failures are logged and do not block sign-in; the variant is then set when the test opens.

## bulk-credentials-export (2026-12-08)
- Same roles as "Reset passwords and send" (Super Admin, HR, College Admin). Scope is re-resolved on the server for every call; a College Admin's scope overrides any `college` filter and any ids sent from the browser (verified: a tampered RVU id from the NIT admin reset nothing).
- Passwords are new, hashed in the DB; plain text exists only in the 1-hour actor-bound sealed token and the no-store download response. Nothing new is logged; the audit row holds the count and ids only.
- "Select all matching" returns ids only, capped at 5,000. Exports are rate-limited (5 per 10 minutes per admin) and share the per-admin in-flight lock with sending.
- Risk accepted by the owner: exporting resets the selected students' passwords.

## bulk-student-delete (2026-12-09)
- New permission, approved by the owner: HR can now delete students (in bulk only); single delete stays Super Admin. College Admins, Interviewers and Viewers are refused by the server (`requireRole(...HIRING_ROLES)`), not just hidden.
- The server filters the requested ids to role CANDIDATE, caps them at 5,000, and requires the typed text `DELETE <count>`. Anyone with an attempt in progress is skipped, re-checked inside the delete statement.
- One audit row per bulk delete holds the actor, count, skipped count and ids; no personal data beyond ids.
- Permanent by design (same cascades as the single delete); there is no undo.

## hiring-drives Part 1: roles and resumes (2026-12-10)
- Roles list, student roles and resumes are edited by Super Admin and HR only (`requireRole(...HIRING_ROLES)` / `apiUser(...HIRING_ROLES)` on the server). College Admin uploads ignore the Roles and Resume link columns and say so.
- Resume links: parsed with `new URL()`, http/https only, max 500 characters; `javascript:` and `data:` are refused on the server. Rendered with `target="_blank" rel="noopener noreferrer"`.
- HR resume upload (`POST /api/resume/[userId]`) reuses the candidate upload's checks (Content-Length bound before reading, 5 MB, type sniffed from bytes, sanitised name), targets candidates only, rate-limited 20 per 10 minutes per admin, audited. No AI extraction on HR uploads.
- "Select all matching" applies the role filter on the server (`matchingCandidateIds`), so bulk resets and deletes never widen beyond the filtered set.

## hiring-drives Parts 2-4: drives, rounds, share links (2026-12-10)
- Writes (drives, rounds, decisions, links) are server actions behind `requireRole("SUPER_ADMIN","HR")`; inputs are checked (`isId`, zod for decisions, at most 5,000 ids).
- College Admins read drives that include their college, through `loadBoard(id, collegeScope(u))`: students, decisions and the CSV are limited to their college. Interviewer and Viewer roles have no drive pages (middleware + `requireRole`).
- Interview notes on round decisions are HR and Super Admin only (owner, 2026-12-23): `loadBoard` drops them whenever it is scoped to a college.
- `/s/[token]` is public by design (owner decision): a 192-bit random token per round, revocable and replaceable, rate-limited 60/min per IP, `noindex`. It shows only name, college and roll number of SHORTLISTED/PASS students; no emails, scores or notes.
- Students reach later-round tests only through a SHORTLISTED/PASS decision in the round before, in a RUNNING drive; the normal one-attempt rule and the test window still apply.
- CSV cells pass through `neutralise` against formula injection; exports are audited.

## retest (2026-12-10)
- `allowRetest` is a server action behind `requireRole("SUPER_ADMIN","HR")`; input checked by zod (`isId`, at most 5,000 ids) and the deadline must be within (now, now + 30 days]. One audit entry per grant with the student ids and deadline.
- The Re-test card and button render only for hiring admins; College Admins and team roles never see them.
- A re-test never deletes data: the old attempt and its proctoring evidence stay, flagged `replacedAt`. Students cannot open a replaced result (`/me/results/[id]` returns 404).
- A grant for a student the test isn't set for creates an inert Retest row; `canTake` still refuses them.

## interview-scheduling (2026-12-12)
- Google access is per user and opt-in (ADR-005). Scopes are limited to `openid email calendar.events calendar.freebusy`; the app can create, move and delete events and read free/busy, nothing else in Google.
- Refresh tokens are stored only as `seal(token, "google-refresh", { actorId: userId })` (AES-256-GCM, `SETTINGS_KEY`), bound to their owner. They are never sent to the browser, logged, put in audit metadata or exported. Google error messages carry only the HTTP status, never the response body (unit-tested).
- OAuth state is `seal(nonce, "google-oauth", { ttlSec: 600, actorId })`: the callback rejects forged, expired or another user's state, so a login swap or CSRF on the callback fails. Both routes require a signed-in SUPER_ADMIN, HR or INTERVIEWER who doesn't have to change their password; redirects are relative.
- Booking, rescheduling, cancelling and criteria are server actions behind `requireRole("SUPER_ADMIN","HR")`, zod-checked; the student must be admitted to the round (same rule as decisions). Scorecards are written only by the assigned interviewer, HR or Super Admin, and only until HR decides (`canEditScorecard`, unit-tested).
- Scorecards are readable by HR, Super Admin and the student's own interviewers in that drive (`canSeeScorecard`, unit-tested). College Admins and Viewers never see them; feedback text is not put in audit metadata.
- Personal data to Google: the student's name and, when present, email go into the calendar event on the interviewer's calendar in the company's Google Workspace, so the student gets the invite (owner decision).
- Known gap: two HR users booking the same interviewer in the same second can both pass the clash check (TECH_DEBT).

## 2026-12-15: client IP and session revocation (specs/bugs/client-ip-session-revoke)
- **Change:** per-IP rate limits (login, attempt start, pilot form, share page) key on `clientIp()`: Railway's `x-real-ip`, else the right-most `X-Forwarded-For` entry. The client-controlled leftmost value is ignored.
- **Change:** `User.passwordChangedAt` is set on own change, admin reset, bulk reset and import resets; `getSession` rejects tokens issued before it. The user who changes their own password gets a fresh token.
- **Residual:** if the app is ever run behind a proxy that neither sets `x-real-ip` nor appends to `X-Forwarded-For`, the IP falls back to "local" for every request (one shared bucket). Deliberate lockout of a known login ID (1 minute) is unchanged.
- **Related:** a stale cookie for an inactive user now goes through `/api/auth/logout` (GET added; it only clears our own cookie and redirects to /login, so a cross-site GET can at worst sign a user out).

## 2026-12-25: company lock (specs/features/hrms-foundation, release 3; ADR-007)
- **Change:** the site connects as `axiom_app`, which owns no tables and cannot bypass row-level security. The company comes from the signed session and is set on the connection. No company means no rows.
- **Change:** the owner login is used only at startup for migrations and is removed from the environment before the site serves. `npm start` refuses to run with it.
- **Startup check:** refuses a login that is a superuser, owns tables or can bypass the lock, any company table without a policy, and any view, materialized view or foreign table.
- **Tested:** every page, action, export and download with another company's IDs, per role; an unlisted route fails the build.
- **Reviewed:** three independent reviews, no Critical or High findings (REVIEW.md).
- **Residual:** the lock cannot help if a session names the wrong company or server secrets are stolen. `RateLimit` and `PilotRequest` hold no company. Someone with the owner login still sees everything.

## 2026-12-25: employee records (specs/features/hrms-foundation, release 5; live 2026-12-25)
- **Change:** nine new company tables, all behind the lock, with links checked to stay inside the company.
- **Who sees what:** one rule in `src/lib/people/access.ts` for a record and for lists, counts and searches; a test compares the two for every viewer and person. HR has no access until Company Admin grants it, and it ends with the HR role. To anyone else the pages do not exist.
- **Private details** (address, date of birth, contacts) load only when asked for. The audit entry is written first; if that fails, nothing is shown. The log names the fields changed, never their values.
- **History** cannot be rewritten, even with the site's own login: a database trigger allows a row only to stop counting.
- **Reviewed:** three independent reviews. One High finding, fixed (REVIEW.md).
- **Residual:** your own record is recognised by work email until accounts are linked (release 7). Private details are stored as plain text in the database, like the rest of it.

## 2026-12-25: moving in (specs/features/hrms-foundation, release 6; live 2026-12-25)
- **Change:** a spreadsheet of people can be imported, undone and exported. Four new columns; no new table.
- **Who:** importing needs access to every employee. Exporting everyone is for the Company Admin only, and is logged before the file is sent.
- **Uploaded files** are encrypted and deleted on confirm, on cancel, or after 7 days, also for a suspended company. Pay, bank, PAN and Aadhaar columns are dropped on reading; a test searches the database for them.
- **Hostile spreadsheets:** limits on size, merged cells, drop-down rules and cell length. The memory flaw this closes also existed in the student and question uploads; it needed a signed-in Company Admin, HR or College Admin.
- **Reviewed:** two independent reviews, all findings fixed (REVIEW.md).
- **Residual:** what an import replaced stays, encrypted, while the import can be undone. An exported file is outside our control once downloaded.

## 2026-12-25: everyone (specs/features/hrms-foundation, release 7; live 2026-12-25)
- **Change:** a new role, `EMPLOYEE`, and pages under `/my`. No new table.
- **What each sees:** employees, their own record; managers, the work details of everyone under them; all, a directory of five fields. Reasons, leaving dates, private details and hiring results stay with HR.
- **Passwords:** HR hands out one-time passwords and sees them once. Every one given is logged, never with the password. An account that gains a staff role gets a new one, so nothing HR handed out opens it.
- **Leaving:** the sign-in ends the day after the last day, on the next click. Only a Company Admin can record that a Company Admin is leaving or link their account, and one who is staying always remains.
- **Candidates:** an account linked to an employee can no longer be changed, reset or deleted by those who look after students.
- **Reviewed:** two independent reviews (REVIEW.md).
- **Residual:** HR can sign in as an employee whose password they just set, until that person changes it. This is logged. HR can end other staff members' access by recording a last day.

## 2026-12-26: offers (specs/features/offer-and-join, release 8; live 2026-12-27)

Change: offer letters with salary, seen and signed by the candidate inside Axiom. Four tables, three routes, a PDF worker, one new dependency (`@cantoo/pdf-lib` 2.11.1, pinned). ADR-008.

What each sees: Company Admin everything; HR with employee access, offers in their legal entities and locations; other HR only the state, on the drive and candidate page; the candidate their own, once approved; College Admin, Interviewer and Viewer nothing. One file decides (`src/lib/offers/access.ts`).

| Threat | Mitigation |
|---|---|
| Reading letters in the database or a backup | Letters and typed pay are sealed with `SETTINGS_KEY`, bound to their own row. On a live site without that key nothing is saved. |
| Opening a letter by resetting the person's password | From approval until the offer ends, only someone who may see the offer can reset, switch off or change that account: single, bulk, upload and downloads, asked again just before saving. Approval also ends any temporary password. A unit test lists every place that writes a password. |
| Approving one's own offer | Refused in code and by a database check. |
| Two actions at once | Every write moves a revision; the candidate's answer holds the row. |
| Hostile PDF or signature | Read in a worker, one at a time, with a time limit and a heap limit. A buffer over 64 MB ends it at once, and total memory is watched as well. PDFs that act are refused. Only the header and picture of a signature are used. |
| Changing a signed letter | The signed copy starts with the approved letter byte for byte; its fingerprint is stored and printed; the database refuses edits to approved versions. |

Found in review and fixed the same day, each with a test that failed first where one was possible: a signature with a second header could use gigabytes; a temporary password given before approval still worked after it; a small PDF could unpack past the heap limit; letters could be sealed with the sign-in secret; opens could push resets off the history; an approval during a long import was missed; the signed copy was rewritten rather than added to; one very long word could hold the server for minutes.

Residual:
- Someone who may see the offer can reset the password, sign in as the person and accept. The record shows the reset. No in-app acceptance can rule this out; Aadhaar signing would.
- Someone who was given a temporary password earlier, used it and set their own keeps that access. The history shows the reset, whenever it was.
- 2026-12-27, before release: the memory watch alone stopped a hostile file late, after up to 1.5 GB (live has 8 GB). With the 64 MB limit the same file peaks at 128 MB.
- The memory watch measures the whole process, so a very large job elsewhere at the same second could stop a good PDF. The person is asked to try again.
- Losing `SETTINGS_KEY` loses every letter. It must also be kept outside Railway.
- Part B: include `JOINED` in `behindOffer` before anything sets that state. Done, see the next entry.

## 2026-12-27: joining (specs/features/offer-and-join, release 9; live 2026-12-28)

Change: ID documents and private details from people who are not employees yet, a second signed letter, and one button that makes an employee. Two tables, two routes, no new dependency.

What each sees: HR what they saw of the offer, now with documents, check, hold and tasks; once someone has joined, only HR who manage that employee, and never their own record. The joiner their own details, documents and letters, and why a document was sent back; not the hold, the check or why a date moved. A task's owner the name, job, place, date and task, nothing else. Managers no letters and no documents.

| Threat | Mitigation |
|---|---|
| Reading ID documents in the database or a backup | Sealed like letters, each bound to its own row; one download route, logged first. |
| Opening them by resetting the person's password | The rule for offers now covers joined people too: only HR who manage them can. |
| A half-made employee, or two | Record, private details and offer change in one transaction that holds the offer's row; the database refuses `JOINED` without a record. |
| Reopening someone else's old record | Only a person who has left, in the viewer's places; the old number is matched exactly. |
| Changing a signed appointment letter | Refused in code and by the database. |
| Keeping ID documents of people who never came | Deleted 30 days after the offer ends. |

Found in two independent reviews and fixed the same day, each with a test that failed first: `%` or `_` in an old employee number picked another person's record; a refusal named an old record outside HR's places; a password HR gave a new employee did not show beside the letter they signed.

Residual:
- HR can sign in with a password they just gave and sign as that person, as with offers. The history now shows every password given.
- An accepted offer that HR changes and then leaves as a draft keeps the person's documents, unseen, until HR sends or withdraws it.
- An HR user who is being hired through a separate candidate account is not recognised as the same person until they have joined.
- Pictures are checked by their first bytes only. They are always sent as a download, never shown in the page.
- Going back to release 8 while someone has joined: that release would let HR outside their places reset their old candidate password. Fix forward instead.

## 2026-12-28: openings (specs/features/openings, release 10; live 2026-12-28)

Change: the first page where anyone, without an account, can send Axiom a file. Three tables, one public route, two private ones, no new dependency.

What each sees: Company Admin and HR everything about a job. An interviewer the resume of someone they are booked with, for that job; the team of a test of that job, of someone who took it. College Admins nothing. The applicant job, date and stage of their own application; never the reason, a score or a name.

| Threat | Mitigation |
|---|---|
| Flooding the form | 20 an hour per address and 300 per company, counted before anything is read; size limit; at most 20 fields; 5 checks at once, 8 seconds each; new applications stop when the database is 85% full, so tests keep running. |
| Hostile file | Type read from its bytes; PDFs opened in the separate worker used for letters; always sent as a download. |
| Finding out who has applied or has an account | Same answer, words and status for a known and an unknown email. |
| Reading resumes in the database or a backup | Sealed with `SETTINGS_KEY`, bound to their own row; one download route, logged first. |
| Taking over an account by applying with someone else's email | Applying makes no account and changes none. When the email has one, HR sees whose and must tick that it is the same person; their password stays. |
| Reading or withdrawing someone else's application by typing their email | A status link speaks only for its own application, also when HR has marked two as one person. |
| Guessing a status link | 32 random bytes; only the fingerprint is stored; no search engine, no address sent onward. |
| Keeping people's data for ever | Deleted 12 months after the job closes; withdrawing deletes the resume at once. |

Found in two independent reviews and fixed the same day: a second application with someone's email could show and withdraw the first one (this changed the approved design); a form with thousands of fields and many slow files at once could hold the server; the middleware copied each upload before the limits ran; a kept comment-view rule gave resume access wider than the job; deleting a candidate left their applications.

Residual:
- Someone can use up a company's 300 an hour and block real people for that hour. HR can pause the job and delete the junk. A puzzle can be added if it ever happens.
- During such an attack a letter HR uploads may wait up to about 40 seconds.
- The email is not confirmed, since nothing is sent. HR hands over the sign-in themselves, so they should send it to the address on the application.
- A company's old web address can be taken by another company once it changes. Matters from release 4.
- Whether Railway's own logs keep status addresses was not checked.
- Not checked on live: that `x-real-ip` can't be set by the sender on this route. It is the rule every other limit already relies on.

## 2026-12-28 — Openings, release 11: referrals

Change: an employee's link per job (`Referral.code`, 16 random bytes), `Application.referredById`, and BR-5: nobody in HR decides on themselves or on someone they referred.

| Threat | Mitigation |
|---|---|
| Deciding on your own referral by direct request | `yours` in `src/lib/openings/referrals.ts` is the one rule, by account and by email. Decisions, offers, interviews, scorecards, tests, re-tests and deletes call it |
| Taking over their account with a new password | `signInsKept` and `linkSignIn` refuse whoever referred them |
| Learning about someone by applying with their email | The referrer sees "Received" for a merged application until HR names them |
| Guessing a link, or using a leaver's | 22 random characters; a wrong or leaver's code names nobody and loses no applicant |
| Another company | `Referral` is locked per company like every table; its links are checked by the database |

Accepted: an application under an unknown email counts as another person, and HR staff without a linked record or matching work email aren't recognised. Status: findings of two independent reviews fixed; the fixes themselves weren't reviewed by anyone else. What is tested and what was only read: specs/features/openings/REVIEW.md.

## 2026-12-28 — Time and exit, release 12: leave

Change: eleven new tables under the company lock, leave requests and approvals, sealed documents, HR's corrections, opening balances from a file.

| Threat | Mitigation |
|---|---|
| Approving or changing your own leave | `mayAnswer` and `theirs` leave out every record that is the viewer's own; year end and opening balances too |
| Seeing a colleague's kind of leave | Colleagues get "Away". For private kinds the manager gets only the dates. Decided on the server |
| Reading a doctor's note | Sealed like offer documents, for the person and HR in scope, never the manager; logged before it is handed over; deleted a year after the leave year |
| HR for some places changing the whole company | Setup, opening balances, groups and departments that leave goes by need someone who looks after everyone |
| Free days: twice at once, or through an optional holiday | One lock per person; the database refuses the same half day twice; a holiday inside leave can't be given up |
| Changing history | The database refuses to edit or delete an entry. Corrections are new entries with a reason and a name |
| Keeping the server busy with far dates or many files | Two years ahead at most; 30 documents a person a year; 5 MB each; the shared upload limit |
| Pay or bank details in a balance file | Such columns are refused on the server; the rest of the file is let go once columns are matched |
| Another company | Every new table is locked, and its links are checked by the database |

Accepted: a manager sees that someone is away on a private kind of leave, and for how long. Status: findings of two independent reviews fixed; the fixes themselves weren't reviewed by anyone else. Details: specs/features/time-and-exit/REVIEW.md.

## 2026-12-29: Time and exit, release 13: probation and exit

Change: four new tables under the company lock, resignations, exits, closing a leaver's sign-in, sealed letters for employees.

| Threat | Mitigation |
|---|---|
| Deciding your own probation or exit | Every HR action finds the person through `mayManage`, which leaves out every record that is the viewer's own |
| Learning that a colleague resigned | Until HR confirms: only the person, the managers above them and HR in scope, by page, count, search, download and leave approvals. The note and reason of HR's own entries never reach managers |
| Learning that you are about to be dismissed | What HR prepares is on HR's pages only. Trying to resign gets the same words whatever HR prepares |
| Someone else resigning for you | Asks for the password, limited to 8 tries a minute |
| A leaver who keeps access | The session check refuses them from the day after the last day; "Close now" switches the account off, whatever its role, and ends a running session at the next click |
| HR switching off someone else's account | Only the account linked to the record. One with only the same email needs a Company Admin. A Company Admin's account needs another Company Admin, and never the last one |
| Reading someone's letter | Sealed and bound to its row; HR in scope, or the person once it is released and while the exit stands; logged before it is handed over |
| An old exit reaching a rehired person | Refused on the server |
| Another company | Every new table is locked, and its links are checked by the database |

Accepted: a resignation HR writes down is seen by the person and their managers at once. Status: findings of three independent reviews fixed; the fixes themselves weren't reviewed by anyone else. Details: specs/features/time-and-exit/REVIEW.md.

## 2026-12-29: Time and exit, release 14: attendance

Change: eight new tables under the company lock, a route that takes marks, a service worker for one page, location allowed on that page, files from attendance devices, closed months for payroll.

| Threat | Mitigation |
|---|---|
| Marking for someone else | The person comes from the session. A mark names whose phone it was pressed on, and is refused for anyone else; on a shared phone it waits, unseen, for its owner |
| Approving or settling your own days | `mayAnswer` and `settleDays` leave out every record that is the viewer's own; a device's file too |
| Following people by their location | Asked only when the button is pressed, only of groups that need it, and only on that page. Kept on the server only for those groups. Managers get it only for a mark outside every site. Gone after 90 days |
| A swap agreed under other circumstances | Same manager, still here that day, no holiday, no leave: asked again when they agree and when it is approved |
| Asking for swaps again and again | 30 an hour for each person |
| Changing the past | The database refuses to change or remove a mark, a sheet or its days. What started rules, their shifts and groups say stays |
| Filling the system with marks | 30 requests a minute; 40 marks within a day either way; 7 days back at most |
| Reading private leave through attendance | Managers read "Leave"; the kind is for HR and the person |
| Names or balances left on a phone | The page without signal is one static file. The phone keeps who marks on it, until the sign-in page opens, and the marks that wait |
| A harmful or prying file | The other importers' limits (5 MB, rows, packed size); pay, bank and ID columns refused; sealed until confirmed, then deleted |
| Another company | Every new table is locked, and its links are checked by the database |

Accepted: a phone can lie about its place and time (late marks say so); whoever holds a signed-in person's phone can mark as them. Status: findings of two independent reviews fixed; the fixes themselves weren't reviewed by anyone else. Details: specs/features/time-and-exit/REVIEW.md.

## 2026-12-29: Time and exit, release 15: rosters

Change: three new tables under the company lock, eight actions, three pages. Colleagues with the same manager see a little of each other's roster.

| Threat | Mitigation |
|---|---|
| Making a roster for someone else's team | Each call finds the team anew: the manager, those above them, or HR in scope. A change names people of that team only |
| Deciding on your own hours or swap | Overtime and swaps leave out every record that is the viewer's own |
| Hours that aren't there | The minutes sent must be those the marks show at that moment; otherwise the answer is refused. The same goes for an answer someone else gave meanwhile |
| Learning about a colleague's leave or plans | A colleague's published shift is shown only for a day that could be swapped. Leave nobody has approved yet is not given away: the list doesn't change, and a refusal doesn't say why. A draft is seen only by whoever may make it |
| Two people changing one day | A change says what the page saw, and is refused when that is no longer so |
| Changing the past | Only today and later can change. A closed month stays; a later answer about overtime comes in the next sheet |
| Another company | Every new table is locked, and its links are checked by the database |

Accepted: colleagues with the same manager can see that someone's shift differs from theirs on a day they could swap.
Accepted: a refusal alone still tells that something about that day has changed for a colleague.

Status: findings of two independent reviews (code, security) fixed; see REVIEW.md. Nobody but the author has reviewed the fixes. No critical finding.

## 2026-12-29: Run the day, release 16: company policies and letters

Change: five new tables under the company lock, eleven actions, three routes, six pages. People accept texts with their password; HR gives out letters that others rely on.

| Threat | Mitigation |
|---|---|
| Accepting for someone else | The person comes from the session, and their own password is asked, with the limit on wrong tries that signing uses. HR records paper copies only for people they manage, never themself, and with the scan |
| Changing what was agreed | The database refuses any change to a published version or an acceptance. Each keeps the text's fingerprint |
| Accepting a text nobody saw | The version the person had open is sent; an older one is refused. The same holds for HR publishing a draft |
| A letter that says something false | It is filled in from the record, and compared with it again before release. Nobody releases a letter to themself, nor one on request to someone who has left |
| A real number on a changed letter | Looking a number up shows HR the letter itself, within the people they look after |
| Reading others' acceptances, letters, scans | Every read finds the person anew within the viewer's scope. Managers see who accepted, no scans. Files are sealed and every opening is logged |
| Hostile PDFs | The checks and the separate, limited reader that CVs use |
| Using up storage or time | One open request for each letter; 200 letters at a time, 25 a step; limits on uploads |
| Another company | Every new table is locked, and its links are checked by the database |

Accepted: a policy's name can change after it was accepted; its text can't, and the log keeps both names.
Accepted: that a PDF was opened before accepting is only checked in the browser.

Status: findings of three independent reviews (code, security, the fixes) fixed; see specs/features/run-the-day/REVIEW.md. The last five fixes were reviewed by nobody but the author. No critical finding.

## 2026-12-29: Run the day, release 17: desks and assets

Change: five new tables under the company lock, sixteen actions, one route, new pages under `/my/desk`, `/console/assets` and `/console/desks`. For the first time people outside HR act on other people, so a second set of access rules stands beside `viewerFor` (ADR-011).

| Threat | Mitigation |
|---|---|
| A desk as a back door to records | A desk reads name, number, job, location, work email and the confirmed last day, never the reason. A test compares every field |
| Acting on another desk's items | Every page and action goes through `deskFor`, on the server. Outside: "not found" |
| Someone who left keeps access | Membership counts only for who works here and can sign in, asked each time |
| Giving oneself an item, or clearing one's own loss | Refused, for HR and Company Admin too. A colleague does it |
| Changing history | The database refuses any change to an entry; days only go forward |
| Two at once | One number for each entry, and the page says which it showed: the second is told |
| Guessing employee numbers | Whether someone exists is said only after the item is found to be one's own |
| A crafted file | The importer's limits and checks, the preview's fingerprint, one kind of file each |
| Another company | Every new table is locked, and its links are checked by the database |

Accepted: whoever is on a desk sees employee numbers, which the directory doesn't show. Without them two people of one name can't be told apart.
Accepted (low): by trying days in the past, a desk member could work out about when a colleague joined. Each success is an entry with their name on it.
Accepted: an item may be removed only by undoing its import. The database trusts the import's id for that, so it holds against the app, not against someone with SQL access.

Status: findings of two independent reviews (code, security) fixed; see specs/features/run-the-day/REVIEW.md. The fixes were reviewed by nobody but the author. No critical or high finding.

## 2026-12-29: Run the day, release 18: helpdesk

Change: four new tables under the company lock, three routes, five actions, new pages under `/my/help`, `/my/desk/questions` and `/console/desks/questions`. For the first time Axiom holds something that HR and Company Admin can't read: private questions.

| Threat | Mitigation |
|---|---|
| Someone reads a private question | One rule, `readable`, for pages, lists, counts, search, files and actions: who answers it and who leads the desk. Lists don't say what it is about. A test opens every page and download as every role and looks for its words |
| The words leak from a copy of the database or from the log | Subject, text, files and file names are sealed. The log says what happened, never a word |
| The log tells who asked | On Settings their own steps show as "Someone, privately" |
| Reading a private one unseen | Each opening, by page or file, is logged first |
| A note reaches the person, or tells them it is there | Notes and their files are left out on the server; lines are counted as the person sees them; note files don't count towards their limit |
| Acting on a question one can't read | Every action finds the question by the same rule, holding it until it is saved. Outside: "not found" |
| Handing a private one to somebody who shouldn't read it | It stays private; at another desk only the person named for the kind, or the lead, can get it |
| A complaint of harassment lands at a desk | No kind may carry that name. Help shows who to contact above the form |
| Someone who left the desk keeps access | Membership is asked each time, also of who answered before |
| Harmful files | PDF, JPG and PNG by content, 5 MB, five a message, 20 a question; always handed over as a download |
| Another company | Every new table is locked, and its links are checked by the database |

Accepted (by design, ADR-011): Company Admin or HR for everyone can make themselves lead of a desk and then read its private questions. That is logged, and the person's page names who can read theirs.
Accepted: HR and Company Admin see how many private questions wait at each desk, and nothing else about them.
Accepted (low): someone with SQL access to the log can see who asked something private, not what. So can Company Admin if release 17 is put back.

Status: findings of two independent reviews (code, security) fixed but the last one; see specs/features/run-the-day/REVIEW.md. The fixes were reviewed by nobody but the author. No critical or high finding.

## 2026-12-30: HR home, release 19: menu and dashboard

Change: one page that counts what waits in every part of Axiom, a list behind each number, one route, one action. No new table and no new right.

| Threat | Mitigation |
|---|---|
| A count or name reaches someone who may not see that person | Each line uses the rule of the page it leads to: employees in the reader's scope, offers they may read. Never themself. HR without employees gets no line about people |
| A private question shows by its number, name or subject | Counted only for who may read it, never with its subject; in the file only "N private". Private leave shows as leave |
| An offer or applicant the reader has an interest in | Offers they made, or of people they referred, are not offered to them for approval. The approval itself checks again |
| The menu hides a page and that is taken for a lock | It isn't one: each page keeps its own check, tested for every role |
| Changed addresses (filters, line, figure) | Only ids and known names are taken; anything else is no filter or "Page not found" |
| Formulas in the spreadsheet | Written by the same helper as every other download |
| Another company | Every page, list, figure and the download are in the two-company test |

Accepted (low): applicants the reader referred count among those to answer; "Days to a yes" names people to all HR, as the job's page does.

Status: findings of two independent reviews in specs/features/hr-home/REVIEW.md. The fixes were reviewed by nobody but the author. No critical security finding.

## 2026-12-30: HR home, release 20: organisation chart, profiles, photos

Change: everyone who works here now sees who reports to whom, today, and each other's photo (owner's approval: D8 and D9 in the design). Before, the directory showed no manager. New: `OrgItem.headId`, table `EmployeePhoto`, three routes.

| Threat | Mitigation |
|---|---|
| An employee sees more of a colleague than D8 lists, by page or direct request | One function reads the chart and one the profile; the joining date goes only to the person, those above them and HR for their place. Employees get today only, whatever date they ask for |
| HR for some places learns of others | They see whom they look after, and the managers above by name and job. On another day a manager outside their places is a name only: no job, no manager of their own, so a planned promotion or move stays unseen. Counts are of the people on their chart |
| A resignation shows before it is told | In Gaps only to HR who look after the one resigning. The chart never shows it |
| A photo carries a location, or isn't a photo | The browser redraws it; the server rebuilds the file from the picture parts alone and refuses the rest, over 1,024 pixels a side, or over 20 scans. Sealed like every other file (ADR-008), served as an image and nothing else |
| Photos of people who left | Only while they work here; the hourly job deletes them afterwards |
| A photo changed for someone else | Only the person, from their own page; whose photo it is comes from the session, not the form (D9). HR can neither add nor remove one |
| A head of another company, or of a location | Refused by the database |
| HR giving themself a new manager, or making a loop | Refused, as for every other change of manager, on every later date too |
| Formulas in the sheet; many downloads | Same helper as every other download; logged first; 10 a minute |
| Another company | Every page, route and action is in the two-company test |

Accepted (low): opening a photo isn't logged. Each photo checks the reader again, so a page of 50 photos asks 50 times: 0.3 s.

Status: findings of two independent reviews in specs/features/hr-home/REVIEW.md. The fixes were reviewed by nobody but the author. No critical finding.

## 2026-12-30: Hiring plan, release 21: the plan at work

Change: people move from round to round, into round 1 and to a draft offer without a press of HR's. An applicant may choose the password of the account made for them, on their private status page. An interview can ask for a picture. Someone turned down because the job is filled can agree to be kept for another. Approved by the owner on 2026-12-30.

| Threat | Mitigation |
|---|---|
| The plan decides against someone, or undoes HR | It writes only steps forward, only where nobody has decided; the database allows its name on no other kind of decision. Each move holds the job's row and asks again whether it still applies |
| Someone moves on by cheating | A medium or high warning, confirmed or not yet looked at, stops the move. So does a test that ended, or a result that changed afterwards |
| Someone in the company favours a person they referred | HR can't decide, pause or keep them; an interviewer's Hire for them waits for HR |
| A stranger applies with another person's email | Existing accounts are never entered without HR. A password can be set only from the applicant's own link, only on the account that very application made, only until the first sign-in, never once an offer was sent. If HR later puts another application on such an account, the password is replaced, sessions end and earlier links set none |
| HR signs in or agrees as an applicant | A link HR made sets no password and can't say yes; who made it is on record |
| Guessing on the public page | Tries counted per link and per address; the same answer for every link that may not |
| The interview's picture | Drawn again without place or camera data, sealed like a resume; only that interviewer and HR; goes with the resume |
| Kept longer than agreed | The words agreed to are stored; taking the yes back empties the other jobs too; otherwise it goes within 12 months of each closing |
| One company sees another | Every new table is under the company lock; the two-company test covers the new pages, actions and files |

Accepted: **nobody proves that an email is theirs**, because email is on hold. Until then a stranger can sit a test under someone else's address; HR sees this in the interview at the latest. Close it when email starts: a code to the address before a password can be chosen. Strangers can reach a test before HR has looked, which costs test questions; the owner chose this.

Status: 7 findings of the independent review fixed (specs/features/hiring-plan/REVIEW.md), 1 older one left as decided.

## 2026-12-31: Hiring plan, release 22: interviews that arrange themselves

Change: the plan holds a time and asks an interviewer and a candidate; both answer by themselves, the candidate signed in or through the private link they got when they applied. An interviewer's hours and own meeting link are stored. Design approved by the owner 2026-12-30.

| Threat | Mitigation |
|---|---|
| Answering for somebody else | Every answer is checked against the interview's own interviewer or candidate; through a link, for that job alone. A link works only if the applicant got it themselves and the account was made for that very application |
| A stranger applied with someone's email | Their link shows nothing of the interview and answers nothing; the account's owner answers signed in |
| A candidate learns what isn't theirs | They get the time, the first name of the interviewer, the link once booked, and nothing else: no score, mark, rating, reason or other person. The fields are listed in a test |
| An interviewer sees too much too early | Resume, picture and scorecard open only once both have agreed |
| Someone interviews a person they referred | Not picked, not by hand, and checked again at each answer |
| Two interviews at one time | The database refuses it for both people, whoever sets them |
| Yes to something they didn't see | An answer carries the time and when it was asked; anything else is refused and shown anew |
| Feeling out an interviewer's calendar | Only offered times can be chosen; 60 tries a minute for each person or address; three changes |
| A harmful meeting link | https only, without a name or password in it |
| One company sees another | `InterviewHours` is under the company lock; the two-company test covers the new pages and actions |

Also changed: the app's database connections run with `jit=off`, a speed setting. The company lock is untouched.

Status: 4 findings of the independent review fixed (specs/features/hiring-plan/REVIEW.md, 2, 4, 6 and 7).

## 2026-12-31: Field hiring, release 24: mandates and people

Change: a new role, Recruiter, who sees only the mandates assigned to them (ADR-013, approved by the owner 2026-12-31). They add people, see their phones and emails, and enter a last salary. Off until a Company Admin switches it on in Settings.

| Threat | Mitigation |
|---|---|
| A recruiter reads another's mandates or people | One gate (`src/lib/field/reach.ts`) asked by every read, and again inside every write once the mandate is held. Theirs or not, the answer is the same "not found" |
| A recruiter opens the rest of the console | Their role is let through to Mandates and their own record alone, in the middleware and on each page |
| Finding out who is known by trying phones or emails | A recruiter is told only that it is known; 60 new ones an hour, counted before anything is looked up |
| A recruiter signs the offer as the candidate | The password they were shown is marked as such. Approving an offer replaces it whoever has signed in since; a later job treats the account as unproven. In the rounds only HR changes the email |
| The last salary | Sealed. Entered by recruiters, read by none. HR reads it only where they may see the offers, and each time is logged first |
| Letting somebody off a rule | A fixed list: sign-offs, consent, phone and email can't be asked for. Nobody answers their own request; the database refuses it too. It ends on its day |
| A lender's name reaches the public | A mandate is on no public page and no referral link; its title never names the lender |
| A crafted sheet | The same reader and limits as the other imports |
| One company sees another | All four new tables are under the company lock; the two-company test covers the new pages and actions |

Remaining: a recruiter could sign in as the person before they do and give the consent for them. It is logged. This is so until email starts.

Status: independent review done, 4 security findings fixed (specs/features/field-hiring/REVIEW.md, 1, 2, 4 and 5).

## 2026-12-31: Field hiring, release 25: salary offered, off-role people, first visits

Change: Axiom keeps the salary offered, for the first time (owner's answer 3, 2026-12-30; SPEC D7, D8). Off-role people are on an agency's payroll. HR records first visits and replaces whoever backed out.

| Threat | Mitigation |
|---|---|
| A salary is read by someone who shouldn't | Sealed (ADR-008), never sent with a page. Read only by HR who may see that offer, never their own, also not under a second account; each reading is logged before it is opened |
| TDS or the agency's fee reaches a letter, or the person | Sealed apart from the rest, under its own name. What makes letters is never given that part; a test holds that one file alone can open it, and searches letters, pages, downloads and the log for made-up amounts |
| A salary is changed after approval | The database refuses it, for the amounts, the time and the employer. Whoever records it counts as having prepared the offer, so somebody else approves |
| A salary outlives its offer | Cleared with the letter, 30 days after the offer ended |
| A recruiter acts past their part | They record no visit, replace nobody and see no reason HR wrote; they can't turn down somebody who joined |
| Favouring someone they referred, or themselves | Refused for visits, replacing and salary |
| Colleagues learn who is off-role | Told only to HR who look after them |
| One company sees another | All three new tables are under the company lock; the two-company test covers the new pages and actions |

Remaining: a salary first recorded after approval can be corrected; each save is logged.

Status: independent review done; findings 4, 6, 9, 10 and 13 in specs/features/field-hiring/REVIEW.md are fixed.

## 2026-12-31: Field hiring, release 26: consent, identity papers, PAN and Aadhaar, audit packs

Change: people from a mandate hand in identity papers after the rounds, with a yes first (owner's answer 3, 2026-12-30; SPEC D8, D9; DESIGN-PART-B, ADR-014). Released switched off. Switching it on is Company Admin's, and waits for the lawyer.

| Threat | Mitigation |
|---|---|
| A whole Aadhaar number is kept | Four digits only. Pictures are covered on the phone, the server keeps nothing of the file but the picture, HR checks each and a refused one is deleted at once. Names, reasons and notes with a whole number in them are refused; a test tries a made-up one everywhere and searches the database for it |
| A paper is opened by someone who shouldn't | Only the person, and HR whose scope covers the place and who isn't that person. A recruiter can add and not open, also not what they added. Each opening is logged first |
| Someone else's PAN is tried out | 20 tries an hour. The answer names nobody; HR sees a name only of people whose papers they may open |
| HR elsewhere gives a new password and reads the papers as the person | Refused from the yes on: only HR who may see the papers can change that sign-in |
| Papers without consent, or after it | The database refuses a paper without a yes, and deletes all of them with it |
| Papers are kept for good | A last day is needed before the switch. Cleared daily, also while switched off |
| A checked number is swapped | Once HR has accepted the card, only HR changes the number |
| A pack holds more than was asked for, or leaves no trace | Made and logged in one step before the first byte; only its maker downloads; refused if a paper has changed, gone or expired. Someone who left, or was hired again elsewhere, is not in it |
| One company sees another | Three new tables under the company lock; the two-company test covers the new pages, routes and actions |

Remaining:
- Whoever goes round the page can send an uncovered picture. It is sealed until HR refuses it.
- That the QR code of an old card holds the whole number is assumed, not confirmed. It is covered either way.
- Whoever adds a candidate sees the first password and could say yes for them. Logged, until email can prove whose address it is.
- A paper stays in old backups until they are deleted.
- An outside review is advised before papers are switched on.

Status: independent reviews done (security, code, database); what they found is in specs/features/field-hiring/REVIEW.md. The fixes were reviewed by nobody but the author.

## 2027-01-01: The agent, release 30: reminders a person sends, and numbers for work messages

Change: once a day Axiom writes reminders; a person opens each in their own WhatsApp and presses send (agent-chases SPEC D1 to D8, ADR-015; approved by the owner 2027-01-01). Released switched off.

| Threat | Mitigation |
|---|---|
| A reminder gives something private away | Fixed wording for each of 15 kinds, with counts and the two people's names only. A test searches every text. Exit and joining tasks read the same; the help desk and harassment are no kind at all |
| Somebody sends or reads another's messages | Only the sender's own; any other "isn't there". What nobody sent goes to the two who answer for the agent, who must manage everyone's records already |
| A private number reaches a manager | Never the one in the private part. Only one a person gave for this, with the words they agreed to, and only to their own manager. It is in no page and no log, only in the address WhatsApp is opened with |
| Candidates are written to without consent | Only after they agreed to words a lawyer has seen, and only while that yes stands |
| The link is used to send people elsewhere | It leads to WhatsApp or back to To send, nowhere else. Never cached, no referrer |
| The agent does too much | It changes nothing but its own three tables and the log; a test compares the whole database after a made-up week. Three messages at most, 20 on a list. One press stops everything |
| It keeps things for good | No text and no number in its records; 90 days. A number goes when its person leaves |
| One company sees another | All three tables are under the company lock; the two-company test covers each page, route and action |

Remaining:
- The sender's own number is seen by whoever gets the message, and WhatsApp carries its text.
- Somebody who takes back their number after WhatsApp was opened may still get that message.

Status: independent reviews done (security, code); what they found is in specs/features/agent-chases/REVIEW.md. The fixes were reviewed by nobody but the author.

## 2027-01-02: Release 31: people read more about themselves, HR adds files, field hiring without a switch

Change: one timeline and one list of documents, for HR and for the person; HR adds documents from before Axiom; promotion letters (employee-timeline SPEC, approved by the owner 2027-01-02). Field hiring has no switch (field-hiring-always-on SPEC, approved the same day).

| Threat | Mitigation |
|---|---|
| People read what was only meant for HR | Their version is made on the server without reasons, names of who recorded it, corrections, plans or the manager's view. A test plants a remark in each and searches for it. HR on their own record gets the same version |
| A letter reaches someone too early, or the wrong person | An added document is HR's alone until released, and can be taken off. A promotion letter can't go out once its change was corrected, unmarked or undone |
| A harmful file is added | The type is read from the content: PDF, JPG or PNG, 5 MB. Sealed (ADR-008), always a download, 100 a person, limited in number per minute |
| Somebody opens another's file by its address | HR in scope and the person once released; anyone else gets 404. Logged first |
| HR rewrites the past | The history still refuses it. Only the mark "promotion" can change, and each time is in the log |
| One company sees another | No new table; the company lock covers the new columns. The two-company test covers each new page, route and action |
| Without the switch more people see field hiring | Who may do what is unchanged: HR, and recruiters their own mandates. Papers and the agent stay off |

Remaining:
- Files aren't scanned for viruses. They are served as downloads only.
- Axiom can't tell whether an added letter is about the right person; HR has to look.

Status: independent reviews done (security, code); what they found is in specs/features/employee-timeline/REVIEW.md. The fixes were reviewed by nobody but the author.

## 2027-01-02: Release 33: roles a company makes itself

Change: a Company Admin makes roles from 15 modules (No access, See, Manage) and three ticks, and gives each user a role and a reach (roles-and-users SPEC, approved by the owner 2027-01-02; ADR-016). Migration `9q_roles`, three tables.

| Threat | Mitigation |
|---|---|
| A page or action nobody thought of opens | Made roles are one new kind of account that no older check contains, so everything is shut until it names its module. A test lists every page, route and action, and fails for one without |
| Today's eight roles change | The same test holds what each of them opens against a record made on the release before |
| Somebody raises their own rights | Only a Company Admin writes roles, users and reach, never their own. The last Company Admin can't be removed |
| A role approves what it may only prepare | Offers, leave, corrections and resignations are refused. So are the ways round: recording leave, settling days, an employee's password, putting somebody under oneself by hand, by file or by undoing, a last day by file while a resignation waits (`staff-limits`) |
| A role reads beyond its reach | Organisations, openings, mandates and employees' places are in the query itself. Nothing chosen means nobody |
| Salary, identity papers or lists leak | Three ticks, off by default, checked where the file or list is made |
| Rights stay after they were taken away | The role is read from the database at each request, not from the sign-in |
| One company sees another | The three tables have the company lock; the two-company test covers them |
| The log tells who somebody is | Ids, role and reach only |

Remaining:
- Made roles with wide rights are the Company Admin's to answer for. The preview says what a role opens.
- Two admins changing one user at the same time: the last one wins. Both are in the log.

Status: independent reviews done (security, code); what they found is in specs/features/roles-and-users/REVIEW.md. A second security review read the fixes and found three more, two medium and one low. Those are fixed, each with a test; these last three fixes were reviewed by nobody but the author.

## 2027-01-02: Release 34: people with experience, with or without a job

Change: HR keeps details and resumes of people who have no account and maybe no job yet (experienced-candidates SPEC, design approved by the owner 2027-01-02; ADR-017). Migration `9r_prospects`, two tables and five columns.

| Threat | Mitigation |
|---|---|
| Somebody sees a person they may not | No job yet: only whoever has every opening. In a job: whoever reaches that job. Asked on the server by every page, action and file. The two-company test covers each |
| "May be here already" gives a person away | Without the right to see them it says only that the details are in use. 120 people and 10 files in 10 minutes for each user |
| Kept longer than they agreed | The words and the day are kept with the person. The hourly job deletes on the day, resume included |
| A resume is read or leaks | Sealed (ADR-008), each opening logged first, always a download |
| A hostile file or link | Files are read as in the other uploads, 500 rows at most, gone after 7 days; links are http or https only |
| The log tells who somebody is | Ids and counts only |
| One company sees another | Both tables have the company lock |

Remaining:
- HR confirms that the person agreed; Axiom can't check it.
- A user who may add people can still learn, slowly, whether an email or phone is in use here.
- After going back to release 32 nobody is deleted on their day (docs/DEPLOYMENT.md).

Status: independent reviews done (security, code); findings in specs/features/experienced-candidates/REVIEW.md. The fixes were reviewed by nobody but the author.

## 2027-01-02: Apply, or leave a profile (release 35)

Design approved by the owner on 2027-01-02 (ADR-018), with the database changes. Live 2027-01-02, after the owner said the lawyer approved the consent's words. Findings and fixes: `specs/features/apply-page/REVIEW.md`.

Change: anyone may leave a profile without a job at `POST /api/apply/[slug]`; an application carries a profile, answers and, if HR asks, the expected salary; HR decides what is asked.

| Threat | Mitigation |
|---|---|
| Flooding | Limits for each address and each company, counted apart from applications'. Profiles stop at 60% of the disk, applications at 85%. Five files are checked at once at most |
| Hostile content | The server checks every field against the form as it is now: kind, length, number, and nothing unknown. Resumes by content, sealed. Words are only ever shown as text; a download can't start a formula |
| Finding out who is known here | The answer is the same for an email we know and one we don't |
| The private link | 32 random bytes, kept as a fingerprint. It shows the company and the day, not what was sent |
| Expected salary | Off at first. Sealed, each for its own row. Seen by Company Admin, HR, and a role with the salary tick; never by interviewers, in no filter |
| Another company's questions or people | The company lock on the new table; the two-company test on every new page, action and route |
| Consent | The words shown are the words kept. A company without a name takes no profiles |
| Keeping it too long | 12 months without a job, then deleted with the resume; withdrawn, at once |

Accepted: requests with nothing in them can use up a company's hour for everyone; the limits are there to protect the server. The short form from before is taken for one release (TECH_DEBT 21). No outside test has been done.

## 2027-01-02: The employee's page and papers (release 36)

Design approved by the owner on 2027-01-02 (ADR-019), with the database changes. Live 2027-01-02, papers switched off. Findings and fixes: `specs/features/employee-profile/REVIEW.md`.

Change: a company may keep PAN, the last four digits of the Aadhaar, and papers of every employee; a profile they write themselves; further private details. Papers and details start switched off.

| Threat | Mitigation |
|---|---|
| Somebody opens papers that aren't theirs to see | One function decides, asked again at every call: the person, and HR who look after them and have Personal papers. Never a manager, a colleague, or HR for themself. Everyone else gets "not found". A line in the log before each opening |
| A whole Aadhaar number is kept | Covered in the browser before it is sent; HR's check behind it, and a picture that isn't covered is deleted at once. Only four digits are stored. Every text field refuses a whole number. A test tries one at every door and searches every table, file and log |
| The database is stolen | Numbers, files and further details are sealed, each for its own row |
| Somebody else's PAN | Refused without saying whose. HR reads whose, as far as they may see that person. Tries are limited |
| Kept without a yes | Nothing is taken before they agree, here or on paper. The words they read are the words kept. HR deletes everything when they take it back |
| Kept too long | Gone the set months after the last day. Papers and details can't be switched on before the months are set |
| Another company | The company lock on all three tables; the two-company test on every new page, action and route |

Accepted: About is kept after somebody leaves until the company sets the months. What a picture shows is for HR to check. After going back to release 35 nothing of this is deleted on its day (docs/DEPLOYMENT.md). No outside test has been done; it is advised before papers go on.

## 2027-01-02: Easy to use, release 37: search, Inbox, Settings

Approved by the owner with the design, the two wider doors included. Reviewed independently: no critical, high or medium finding; three low ones fixed (specs/features/easy-to-use/REVIEW.md).

| Threat | Mitigation |
|---|---|
| Search finds what somebody can't open | It asks each list's own rule (`peopleWhere`, `listDirectory`, `reachOf`, `sees`), in the company's own login. Private questions, cases, papers, salary and PAN are never searched. Tested for every role and across two companies |
| Names in the address log | Search is a POST, its answers are not kept, a failure logs the kind and never the words |
| Search used to copy a list, or to load the server | 120 a minute for each person; five of a kind; nothing beyond their own lists |
| The Inbox shows more than the page it stands for | Each kind comes from that page's own function. A private question shows no subject; a reminder names nobody |
| Answering in the Inbox goes round a check | The same server actions as before, each asking who may |
| Settings opens for more people | HR, and made roles with something to set up. It lists only what each may change, and every page under it keeps its own check |
| A recruiter reaches the HR side | Two pages more in the middleware, `/console/inbox` and `/console/to-send`, both their own; every other is tried in the two-company test |
| The browser learns of pages that are shut | Menu, New, search and tabs are chosen on the server |
