# TESTS: landing-pilot

| Check | Result |
|---|---|
| `tests/unit/pilot.test.ts` (validation, trimming, caps, the four types) | PASS 4/4 (failed before `src/lib/pilot.ts` existed) |
| `tests/unit/access.test.ts` (`SUPER_ONLY_PAGES` now includes `/console/pilots`) | PASS |
| `npm test` | PASS 242/242 |
| `npx tsc --noEmit`, `npm run lint`, `npm run build` | PASS |

Throwaway `copycheck` stack on 127.0.0.1:3210, demo seed; removed afterwards, live stack untouched.

| AC | Check | Result |
|---|---|---|
| AC-1 | Played the 3 questions at 1280: one deliberately wrong answer | "2 of 3", correct; no network call from the quiz |
| AC-2 | "Run a free pilot" in the header (375 and 1280), the hero, the quiz result and the pilot section | Present; all go to `#pilot` |
| AC-3 | Valid request, then the console as the Super Admin; HR and the College Admin | Saved row shown to the Super Admin; HR 404 with no nav item; College Admin 404 |
| AC-4 | Name "A", a bad email, no type | One message under each field, values kept, rejected by the server (`noValidate`) |
| AC-5 | Honeypot filled, then real sends 2–6 | The honeypot showed thank-you and stored nothing; the 6th was refused ("You've sent a few already…"); DB holds 5 rows |
| AC-6 | Copy review | No customers, logos or invented numbers; no "3PL", "EAP" or "IRT" |
| AC-7 | 375 full page and 1280 | No sideways scroll (scrollWidth 375); sections stack |

Not checked: a screen reader pass, and keyboard-only use of the quiz. The quiz options are native buttons in a labelled radiogroup, but nobody walked them by keyboard.
The rate limit is per server instance and resets on restart (DESIGN, Security).
