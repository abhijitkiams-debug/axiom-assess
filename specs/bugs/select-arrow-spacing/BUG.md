# BUG REPORT

Status: Done (2026-12-04)
<!-- "Status: Approved" only after the human approves the fix scope. -->

## 1. Summary
Dropdowns (`<select className="input">`) draw their arrow right against the rounded border, with no gap. Reported on the Results filters (College, Batch, Branch); the same class is on 27 selects across the console.

## 2. Steps to Reproduce
1. Sign in as HR or Super Admin.
2. Open an assessment, then the Results tab (or Analytics).
3. Look at the College / Batch / Branch selects.

## 3. Expected vs Actual
- Expected: the chevron sits inside the field with the same inner gap as the text on the left (about 14 px).
- Actual: the chevron touches the right border (screenshot from the user, 2026-12-04).

## 4. Environment
Production (Railway, 8da7542) and local; seen in the user's browser on macOS.

## 5. Impact and Severity
Low: cosmetic, no data or access impact. Every select in the app looks cramped.

## 6. Root Cause
`.input` in `src/app/globals.css` sets `px-3.5` but leaves the browser's native select arrow. WebKit/Blink draw that arrow at the right edge of the box and do not honour the right padding, so it sits on the border.

## 7. Fix
One rule in `src/app/globals.css`: `select.input` gets `appearance: none`, `padding-right: 2.5rem` and a chevron drawn as a background image (ink-500 colour) at `right 0.875rem center`. Every select picks it up; no component changes. Text inputs are untouched.

## 8. Regression Test
`tests/regression/select-arrow-spacing.test.ts`: reads `globals.css` and asserts the `select.input` rule has `appearance-none` (or `appearance: none`), right padding of at least 2.5rem, and a background chevron. Fails before the fix, passes after.

## 9. Verification
- Regression test failed before the fix (0 pass, 1 fail), passes after.
- `npm test` 237/237, typecheck clean, lint clean, `npm run build` compiled.
- Built CSS rendered in Chromium: the chevron sits about 14 px inside the border on narrow, wide and long-text selects; long text stops before the chevron; text inputs unchanged.
