# TESTS: copy-voice, phase 1 (candidate screens)

| Check | Result |
|---|---|
| `npm test` | PASS 237/237 (mail tests still assert login ID, password, link, test name, escaping) |
| `npx tsc --noEmit` | PASS |
| `npm run lint` | PASS (apostrophes in JSX use ’) |
| `npm run build` | PASS |
| AC-2 grep: "institution", "proctoring", "candidate", "assessment" in candidate-screen copy | Only code identifiers remain |
| Browser, throwaway `copycheck` stack on 127.0.0.1:3210 (removed after; live stack untouched) | Login (375px), home (375px), rules and consent (375px), results (1280px): copy reads right, no new overflow. Wrong-password API message checked. |

Not checked in a browser: system check, photo and test room (the headless browser has no camera, and every demo test needs one); covered by build, lint and typecheck only. The last three wording edits (mic rule, review rule, root page title) were made after the stack was built; they are covered by build and lint only.

Pre-existing, not changed: "Not open yet" wraps on two lines at 375px.
