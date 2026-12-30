# TESTS: The hiring plan

## Release 21: the plan at work (Part A)

`rules` = `tests/unit/plan-rules.test.ts`; `tables`, `moves`, `hr`, `entry`, `offers`, `closing`, `waiting` = `tests/integration/plan-*.test.ts`; `plans`, `proof` = `tests/integration/plans.test.ts`, `interview-proof.test.ts`.

| Criterion | Tested by |
|---|---|
| FR-A1 a role's plan, its settings and limits | `plans` "kept in order", "what a plan can't be"; `rules` "what a mark can be" |
| FR-A1 the picture of an interview | `proof`, all |
| FR-A2, AC-6 a job copies the plan; changing it changes no job | `plans` "a new job starts with its role's plan", "a round's settings change until someone is in" |
| FR-A3, AC-1, AC-2 who moves by themselves, and who doesn't | `rules`; `moves` "at the mark", "an interview moves people on only with Hire" |
| Sourcing → round 1 | `entry` "whoever applied", "everyone else is left to HR", "nobody enters while" |
| The applicant's own password | `entry`, the last five |
| Last round → draft offer | `offers`, all |
| Ready to join | `tests/integration/joining.test.ts` |
| FR-A4, BR-1, BR-4 HR's word stands; the plan writes only steps forward | `hr` "whatever HR presses", "moved back by HR"; `moves` "the plan has written only steps forward" |
| FR-A5 a result that changed | `moves` "whose result changed"; `waiting` "a result that changed later" |
| FR-A6, AC-8 filled and closing | `closing`, all |
| FR-A7 pausing one person or a job | `hr` "a whole job can wait", "nobody pauses for" |
| FR-A8 the trail | `hr` "the trail says when" |
| BR-2 people one referred | `hr`, `closing` and `proof` |
| BR-5, AC-3 each move once | `moves` "a hundred who finish together"; `entry` "HR and the plan at the same moment", "two hundred people" |
| AC-7 with HR deciding, as today | Every earlier test of openings, drives and offers, unchanged; `hr` "in a job where HR decides"; `closing` "a job HR decides alone" |
| AC-9 no score, mark or rating reaches a candidate | `closing` "in the words they saw"; the two-company test's pages for candidates; security review |
| AC-10 companies, phone, keyboard | `tests/integration/isolation.test.ts`, `tables` "links stay inside the company"; browser, below |
| The dashboard line, FR-B10 in part | `waiting`, all |

| Check | Result |
|---|---|
| Type check, lint, build, schema against migrations | Clean |
| All tests, on the final code | 1,293 of 1,293 pass |
| Speed, 200 jobs, 20,000 applicants, 6,900 people waiting | Dashboard 1.2 s, the waiting list 0.8 s, every other page 15 to 51 ms. The runner with nothing to do 0.1 s; 100 people who finish at once moved in 0.9 s; 200 enter one job in 5.2 s; 200 draft offers 0.9 s. On a laptop |
| Browser, 1360 and 375 px | Nothing scrolls sideways, no error in the console. A role's plan made, saved and reordered by keyboard; round settings; way through and pause; the dashboard line and its list; filled job, closing, keeping; yes and taking it back, by link and signed in; a password chosen, a weak one refused, signed in with it, and then no second one; an interview's picture, and a file that isn't one refused |
| Rehearsal on a copy of live (backup of 2026-12-30 15:13, 89 tables, 53,331 rows, no way to the internet) | Two new tables, no old row changed. The pages answer. Release 20 starts on the new database; undo, release 20, and release 21 again all work. Two small changes to screens came after it: Up and Down keep the keyboard's place, and messages no longer break inside a word |
| Warnings on that copy | Of 673 finished tests 417 (62%) have no medium or high warning and would move at the mark; 256 (38%) would wait for HR |
| Live | Not released yet |

Not tested: a real phone, a screen reader.

AC-3's second half (each is offered a time) and AC-4, AC-5 belong to release 22.
