# Design: bulk credentials export

Reuses the reset → sealed token → `POST /api/credentials/download` path. No schema change.

## Pieces
- `candidateWhere(scope, filter)` in src/lib/students.ts: the Candidates filter, moved out of the page so the
  page and the server agree. A College Admin's scope always overrides the `college` param (BR-1, AC-3).
- `matchingCandidateIds(filter)` server action: ids of every candidate matching the filter in the actor's scope,
  max 5,000 (MAX_SEND); above that, an error asks to narrow the filter. Ids only, no personal data.
- `resetForDownload({ userIds })` server action: same lookup and eligibility as "Reset passwords and send"
  (active, in scope, not mid-test, usable name; no email needed), hashes, updates in chunks (shared
  `applyResets` helper, also used by runSend), seals a 1-hour actor-bound token, audits
  `export-credentials` with the count. Same per-admin in-flight lock as sending; rate limit 5 per 10 min.
- Download route: adds a College column (name read from the DB).
- UI: `SelectPage` header checkbox (toggles row boxes on this page); SendSelected gains "Select all N
  matching" (shown when the filter matches more than the page) and "Reset passwords and download", which
  confirms with the count, resets, then fetches the file at once; the existing download button stays for repeats.
  SendSelected is keyed on the filter, so changing the filter clears "all matching".

## Security
Server re-resolves scope on every call; ids from the client are filtered by `collegeId: scope`. Passwords exist only
in the sealed token and the response body (no-store). Nothing new is logged.

## Deviation from the spec (edge case, disabled students)
Disabled students are skipped, as the existing reset and download already do; the summary counts them.
