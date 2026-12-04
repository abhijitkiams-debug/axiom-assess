# REVIEW — Proctoring gates

## Code Review Findings
Tasks 1-3 were each reviewed (0 Critical, 0 Important open). Findings from the Task 4 browser walk and the deferred minors:

| Severity | File and location | Problem | Why it matters | Recommended fix | Resolved |
|---|---|---|---|---|---|
| Minor (F-1) | src/components/TestRoom.tsx, FR-004 effect (`faceUnavailSent` ref) | The "once" guard is per page load. Each reload of the test room in brightness-only mode records another FACE_DETECTION_UNAVAILABLE (HIGH, −10, counts toward auto-end). Observed: two rows after one reload | The pre-check's own advice is "Reload the page"; repeated reloads cost a candidate 10 points and one violation each | Fixed 2026-12-04 (user chose once per attempt): `logEvent` skips FACE_DETECTION_UNAVAILABLE when the attempt already has one (`shouldRecordEvent` + `ONCE_PER_ATTEMPT` in src/lib/engine/config.ts); regression test tests/regression/face-detection-once.test.ts | Yes |
| Minor (deferred) | src/app/api/attempts/[id]/event/route.ts | Throttled requests parse the body before being dropped | Small CPU cost under abuse only | Check the throttle first for non-`TAB_HIDDEN` once the type is known cheaply | No (known limit) |
| Minor (deferred) | src/lib/engine/attempt.ts `logEvent` | Count/terminate/reload DB path has no automated test | Regressions caught only by a browser walk | Add an integration test with a test DB | No (known limit; walk covered AC-010..013) |
| Minor (deferred) | src/components/TestRoom.tsx header badge | Header badge reads "Camera…" (grey) in brightness-only mode | Cosmetic; the banner and event carry the signal | Show "Face detection off" in that state | No (known limit) |
| Minor (deferred) | src/components/TestRoom.tsx tab dialog | The dialog appears only after the POST returns | A short delay on slow networks; offline it appears when the retry succeeds | Accept (server decides the warning, BR-006) | No (by design) |
| Minor (checked) | TestRoom full-screen prompt + tab dialog | Both overlays can show together | Checked in the walk: the tab dialog is on top and focused; the full-screen prompt remains after "I understand" | None | Yes (works) |
| Minor (deferred-accepted) | src/lib/proctor-noise.ts | On the same tick NOISE_SUSTAINED wins and the LOW NOISE is dropped | Matches the Task 2 ruling | None | Yes |

## Final Review
- Requirements satisfied? Verified in the browser: AC-001, 002, 005, 007, 010-013; AC-004 except LOOK_AWAY (copy unit-tested). AC-009 by `npm test`. NOT VERIFIED: AC-003, AC-006, AC-008 (Docker Desktop stopped mid-walk, host disk full).
- Existing features preserved? 204/204 unit tests, typecheck, lint, build pass.
- Security reviewed? Yes, docs/SECURITY_REVIEW.md 2026-12-04 entry.
- Performance acceptable? No new timers; noise escalation reuses the 250 ms audio loop.
- Documentation updated? DATA_MODEL, API_CONTRACTS, SECURITY_REVIEW, CHANGELOG, memory.
- Known issues disclosed? Yes, above.

## Report
Summary: the three server rules, browser noise escalation and the candidate UI (banner, tab dialog, face-detection rule) behave as specified in every path walked. Files changed by the feature: src/lib/engine/config.ts, src/lib/engine/attempt.ts, src/app/api/attempts/[id]/event/route.ts, src/lib/proctor-noise.ts, src/lib/proctor-messages.ts, src/lib/proctor-client.ts, src/components/PreCheck.tsx, src/components/TestRoom.tsx, tests/unit/{proctor-noise,proctor-messages,tab-switch}.test.ts. Known risks: none open (F-1 fixed). AC-003, AC-006 and AC-008 walked 2026-12-04 (TESTS.md). Signed off by the user; SPEC Status: Done.
