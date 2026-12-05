# BUG REPORT: half-screen window and half face are not caught

Status: Done (2026-12-05)
<!-- "Status: Approved" only after the human approves the fix scope. -->

## 1. Summary
Reported by the owner (2026-12-05): during a test, putting the browser in half the screen gives no warning and never ends the test; a face half out of the camera view is not flagged.

## 2. Steps to Reproduce
1. Start a proctored test. Snap the browser to half the screen (Windows Win+←, Mac Split View) and use another app beside it.
2. Or move so half your face leaves the camera frame.

## 3. Expected vs Actual
- Expected: a split window is treated like leaving the test (warning 1, warning 2, then the test ends); a half face is flagged and the candidate is told.
- Actual: nothing for the split window except a low "window lost focus" note; the half face only gets a low "off-centre" note after ~7 s, which never counts toward ending the test.

## 5. Impact and Severity
High. Both are easy ways to look things up or get help during a hiring test.

## 6. Root Cause
1. `TestRoom.tsx` watches `visibilitychange` (tab hidden) and `fullscreenchange`. A split window stays visible, and Mac Split View keeps the browser "full screen" in half the display, so neither fires. Clicking the other app only fires `blur` → `WINDOW_BLUR` (LOW, never counted).
2. `proctor-client.ts` marks a face "off-centre" only when its centre is far from the middle; a face cut by the frame edge often is not. `LOOK_AWAY` is LOW (not counted toward `maxViolations`) and needs 5 checks in a row.

## 7. Fix
1. **Split window.** Every 2 s and on resize, the test room checks the window's real size (`outerWidth`, not affected by browser zoom) against the screen. Narrower than 85% of the screen = split. On each change to split: report `WINDOW_SPLIT` and cover the test with "Make the test window full size". `WINDOW_SPLIT` counts in the same 3-strike counter as leaving the tab: warning 1, warning 2, then the test ends ("Left the test tab or split the screen 3 times").
2. **Half face.** A face whose box touches the frame edge, or whose centre is far off, is "partly out of view". It is flagged after ~3 s (2 checks, was 5), as MEDIUM (counts toward ending the test, like no face), and the candidate sees "Keep your whole face in the camera view."

Not changed: full-screen exit, tab switching, no face, multiple faces.

## 8. Regression Test
- `tests/unit/split-window.test.ts`: `isSplitWindow` true for a half-width window, false for a full or nearly full one, false for bad sizes.
- `tests/unit/face-edge.test.ts`: a face box touching any frame edge is partly out of view; a centred one is not.
- Existing `tabSwitchOutcome` tests extended: WINDOW_SPLIT and TAB_HIDDEN share the count.

## 9. Verification
- New tests `split-window`, `face-edge`, extended `tab-switch` and the updated pinned copy in `proctor-messages` failed before the fix (8 failures) and pass after. `npm test` 262/262; typecheck and lint clean.
- Browser (throwaway stack, Chrome, camera off for this run, screen width forced to 1920 because headless Chrome reports the window as the screen): window at 900 px → cover "Make the test window full size" + "Warning 1 of 2"; again → "Warning 2 of 2"; third → test ended, "Left the test tab or split the screen 3 times", three `WINDOW_SPLIT` rows.
- Two splits within 10 s count once, the same existing rule as tab switches (server de-bounce).
- Split detection runs only when the assessment requires full screen (the default).
- Half face: checked by the owner with a real camera on the local copy (2026-12-05), "it works".
