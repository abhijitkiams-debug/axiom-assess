# DESIGN — Proctoring gates

Technical design for [SPEC.md](SPEC.md) (Approved 2026-12-04).

## 1. Affected Modules
| Module | Today | Change |
|---|---|---|
| `src/lib/engine/config.ts` | `EVENT_RULES` | Add `NOISE_SUSTAINED` (MEDIUM, −5) and `FACE_DETECTION_UNAVAILABLE` (HIGH, −10). Export `TAB_SWITCH_LIMIT = 3`. |
| `src/lib/proctor-noise.ts` (new, pure) | — | `stepNoise(state, loud)` → `{ state, flag: "NOISE" \| "NOISE_SUSTAINED" \| null }`. One 250 ms tick at a time. Unit-testable. |
| `src/lib/proctor-client.ts` | The audio loop keeps its own `loud` streak | The audio loop calls `stepNoise`. The `NOISE` timing (~3 s) is unchanged. |
| `src/lib/engine/attempt.ts` `logEvent` | Logs, penalises, auto-ends at `maxViolations` | For a recorded `TAB_HIDDEN`, counts the attempt's `TAB_HIDDEN` events inside the same transaction. At `TAB_SWITCH_LIMIT`, it ends the attempt with `finalizeAttempt(id, "TERMINATED", "Left the test tab 3 times")`. Otherwise it returns `tabSwitches`. |
| `src/app/api/attempts/[id]/event/route.ts` | Rate limit of 40/min returns `throttled` | `TAB_HIDDEN` skips the throttle, so a switch is never dropped. Rejecting the event would only hurt the candidate who sent it, so nothing is gained by abusing this. |
| `src/components/PreCheck.tsx` | `faceOk` is true in brightness-only mode | `faceOk` needs `faces === 1` whenever the webcam is required. Brightness-only mode shows the FR-003 message. |
| `src/components/TestRoom.tsx` | `onFlag` → `report()` only; banner only for tab and clipboard events | `onFlag` → `report()` plus `flash(BANNER[type])`. When the detector status first reads `luminance`, report `FACE_DETECTION_UNAVAILABLE` once with a snapshot. The `TAB_HIDDEN` response opens a tab-warning dialog. The banner gets `role="alert"`. |
| `src/lib/proctor-messages.ts` (new) | — | `BANNER: Record<string, string>`, the BR-003 copy, plus `tabWarning(n)`. Pure, and shared by the test room and the tests. |

## 2. Data Changes
None. `ProctorEvent.type` is a string, so the new types are new values only. The tab-switch count is `count(ProctorEvent where attemptId, type = "TAB_HIDDEN")`, and the existing `ProctorEvent(attemptId)` index covers it. Update docs/DATA_MODEL.md only to list the new event types.

## 3. API Contracts
`POST /api/attempts/[id]/event`:
- The `type` may now be `NOISE_SUSTAINED` or `FACE_DETECTION_UNAVAILABLE`. Both are accepted through `EVENT_RULES`.
- A recorded `TAB_HIDDEN` returns `{ ignored: false, terminated: false, violations, integrity, tabSwitches: 1 | 2 }`. The third returns `{ terminated: true }`.
- A de-bounced `TAB_HIDDEN` (within 10 s) returns `{ ignored: true }` and shows no dialog.

Update docs/API_CONTRACTS.md.

## 4. UI / UX
- **Banner:** the existing amber bar under the header, now `role="alert"`, shown for 4 s. The newest message replaces the old one.
- **Tab dialog:** a modal built from the same classes as the existing submit-confirm dialog. Title "Warning N of 2", the FR-006 text, and one "I understand" button that gets focus. The timer keeps running and the dialog doesn't pause the test.
- **Termination:** the existing "Your test was ended" screen.
- **PreCheck:** the face row reads "Face detection isn't available in this browser. Reload the page or use the latest Chrome or Edge." in the existing amber text. Continue and Capture stay disabled.

## 5. Security Implications
- The server owns the tab-switch count and the termination; the client only shows the result. A client that never posts `TAB_HIDDEN` avoids the limit, which is true of every client-side signal today, and staff still see the integrity data.
- No audio leaves the browser. No new personal data is stored.
- Exempting `TAB_HIDDEN` from the throttle is safe: a forged `TAB_HIDDEN` only ends the sender's own attempt, and `ownAttempt` still applies.

## 6. Backward Compatibility
- Attempts in progress during a deploy: their existing `TAB_HIDDEN` events count. A candidate with 3 or more earlier switches is ended on their next switch.
- Old attempts and the staff review pages are unaffected. Unknown labels fall back to the type name today, and the new types get labels.
- Assessments with the webcam off: PreCheck and the detector rule don't apply (BR-001).

## 7. Alternatives Considered
- **A `tabSwitchCount` column on `Attempt`:** faster to read, but needs a schema change and has to be kept in sync. Counting events is exact and small, at most a few rows. Rejected.
- **Escalating noise on the server** (spotting repeated `NOISE` events): the 10 s de-bounce and network gaps make continuity unreliable there. The browser already samples every 250 ms. Rejected.
- **Pausing the timer while the tab dialog is open:** gives candidates a way to stop the clock. Rejected.

## 8. Decisions
No new ADR. These rules stay inside the existing proctoring model.
