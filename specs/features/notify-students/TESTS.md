# Tests: notify-students

| AC | Test | Result |
|---|---|---|
| Mailjet transport (POST v3.1/send, Basic auth, From/To/parts, attachments, 401 and unvalidated-sender messages) | tests/unit/notify.test.ts | pass |
| AC-1 test-open email: link, IST closing time, no password | tests/unit/notify.test.ts; local Mailpit: 72 emails, one each, from Settings sender | pass |
| AC-2 next-round email: round N, test link or "book" | tests/unit/notify.test.ts; local Mailpit: 10 emails = 10 SHORTLISTED in round 1 | pass |
| AC-3 interview booked/moved/cancelled email | tests/unit/notify.test.ts (content only) | pass; not run end to end locally (Google Calendar not configured on the local copy) |
| AC-5 no double email in the same hour | local: second press showed "Sent 0, 72 already emailed this hour."; Mailpit still 72 | pass |
| Full suite | `node --import tsx --test "tests/**/*.test.ts"` | 370/370 |

Known limit: dedupe is per clock hour (notifyBatchKey), not a rolling hour.
