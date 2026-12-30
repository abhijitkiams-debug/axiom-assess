# TESTS: HR home

## Release 19: menu and dashboard

`menu`, `late` = `tests/unit/menu.test.ts`, `home-late.test.ts`; `hiring`, `people`, `figures`, `book`, `limits` = `tests/integration/home-*.test.ts`.

| Criterion | Tested by |
|---|---|
| FR-A1, FR-A4, AC-A1 same links for every role; sections from eight pages | `menu`, all |
| FR-A2, FR-A3, AC-A2 menu by keyboard, remembered, two presses on a phone | Browser, below |
| BR-1 each page keeps its own check | `isolation.test.ts`, over every page, route and action in the build |
| FR-B1 each line: how many, late, oldest, its list | `hiring` and `people`, one test per line; "the page counts the same rows", "a line says how old" |
| FR-B1, AC-B2 late on the right day | `late`, all; `hiring` "applicants nobody answered", "someone who joins in half a year"; `people` "leave: whose answer", "corrections and swaps" |
| FR-B2 the days can be changed | `limits`; `hiring` "a changed limit counts from the next look"; browser |
| FR-B3 the ten oldest late things | Browser |
| FR-B4 figures | `figures` "each figure, now and in each of the last 12 months", "the same numbers as the job's page", "nothing to work with is a dash" |
| FR-B5 funnel | `figures` "the funnel over open jobs" |
| FR-B6, AC-B1 a number is the length of its list, for every filter | `figures` "a number is the length of its list"; `hiring` "every filter narrows a line"; `people` "filters hold for people too"; browser, all 15 lines |
| FR-B7, AC-B3 whose, and nothing private | `people` "a private question", "HR for some places", "HR without employees", "nothing private is anywhere"; `book` "a private question is on the page" |
| FR-B8 the sheet | `book`, all |
| AC-1 companies and roles | `isolation.test.ts` |
| AC-2 phone, keyboard, states | Browser, below |
| AC-3 nothing else changes | Every existing test; rehearsal on a copy of live |

| Check | Result |
|---|---|
| Type check, lint, build | Clean |
| All tests, on the final build | 1,169 of 1,169 pass |
| Speed: 1,000 people, 200 jobs, 20,000 applicants, 9,000 interviews, 1,000 offers (goal: 2 s) | The whole dashboard 1.2 s, by place 1.1 s; a list 0.04 to 0.1 s, offers to approve 0.7 s, policies 0.8 s; a figure 0.1 s; the funnel's list 0.9 to 1.0 s; the download 1.5 to 1.8 s, at worst 1.9 s. Middle of repeated runs, one reader at a time, on a laptop |
| Browser, 1360 and 375 px | Nothing scrolls sideways. Menu by Enter and Space; the open section is remembered, and works when the browser refuses storage. On a phone two presses to a page; Escape closes and gives the focus back; turning to a wide screen closes it. The old probation link lands on the new page. Filters hold into a list and its pages. A figure by month. Funnel by source. Changing the days. Unknown addresses: "Page not found" |
| Rehearsal on a copy of live | On the backup of 2026-12-30 (88 tables, 53,306 rows; no way to the internet): starts, no table changes. The dashboard opens in 0.7 s right after a start, ten more pages and the download work. Live has no jobs or employees yet, so it says what to do first. Release 18 starts on it again. Done before the "oldest" text was added to each line; that adds nothing to the database |

Not tested: a real phone or tablet, a screen reader, many people opening the dashboard at once.
