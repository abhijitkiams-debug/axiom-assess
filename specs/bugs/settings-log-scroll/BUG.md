# BUG REPORT

Status: Done (2026-12-29; approved by the user the same day: "fix this")

## 1. Summary
On a phone the whole Settings page scrolls sideways.

## 2. Steps to Reproduce
1. Sign in as Company Admin on a screen 375 px wide.
2. Open Settings and swipe left.

## 3. Expected vs Actual
- Expected: the page stays put; only the log moves, inside its card.
- Actual: the page is 182 px wider than the screen.

## 4. Environment
Live since the log was added; found in the browser check of run-the-day release 18.

## 5. Impact and Severity
Low: looks and comfort only.

## 6. Root Cause
The table of the audit log is wider than a phone and nothing around it scrolls. The card is a grid item, which by default grows with its content, so a scrolling box alone changes nothing: the first try had only that, and the browser showed it.

## 7. Fix
`src/app/console/settings/page.tsx`: the table stands in a box that scrolls sideways by itself, reachable by keyboard and named "Audit log", as the desk figures already do. The card gets `min-w-0`, so that it stays as wide as the screen.

## 8. Regression Test
`tests/regression/settings-log-scroll.test.ts`. Failed before the fix, passes after.

## 9. Verification
In the browser at 375 px: the page is as wide as the screen, the log moves by 198 px inside its card, with the arrow keys too. At 1360 px nothing changes. Type check, lint, build and all tests pass (run-the-day TESTS.md, release 18).
