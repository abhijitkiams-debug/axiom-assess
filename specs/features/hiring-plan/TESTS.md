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
| Live | Deploy b85702eb, 2026-12-30. The sign-in page answered all 48 checks during the change. Two new tables, both locked, no old row changed. New pages and the picture ask for a sign-in. Not looked at signed in |

Not tested: a real phone, a screen reader.

AC-3's second half (each is offered a time) and AC-4, AC-5 are tested in release 22, below.

## Release 22: interviews that arrange themselves (Part B)

`free` = `tests/unit/interview-free.test.ts`; `times`, `tables`, `mine`, `held` = `tests/integration/interview-times.test.ts`, `interview-times-tables.test.ts`, `interview-mine.test.ts`, `interview-held.test.ts`.

| Criterion | Tested by |
|---|---|
| FR-B1 hours, most a day, own link | `free` "hours are read as typed"; `times` "hours: saved", "their most a day holds" |
| FR-B2 whom and when; leave; fewest that week | `free`, the first eight; `times` "approved leave and a last day", "nobody interviews someone they referred" |
| FR-B3, FR-B5, AC-5 both say yes to the same time | `times` "a time is held", "both say yes in the same second", "a yes names its time" |
| FR-B4, D5 another time, up to six, three changes | `free` "up to six"; `times` "another time", "three changes", "none of these suits" |
| FR-B6 silence, in working days | `free` "silence counts in working days"; `times` "silence is noticed though the time comes first", "so is a candidate's", "silent for one working day", "silent for two working days" |
| FR-B7 moving until 4 hours before | `times` "a booked interview moves until 4 hours before, to the minute" |
| FR-B8 scorecard late after one day; didn't come | `held` "a scorecard is late"; `times` "didn't come" |
| FR-B9 HR by hand | `times` "HR sets it by hand", "HR adds a link"; `tests/integration/interviews.test.ts` |
| FR-B10 the dashboard | `held` "waiting for a yes", "no interviewer free", "what the plan gave up on" |
| BR-2 people one referred | `times` "nobody interviews someone they referred", "a referral that came to light" |
| BR-3, AC-4 never two at one time | `tables` "nobody interviews, or is interviewed, twice"; `times` "the last free time wanted by two", "two choose the same", "by hand, a held time is as taken", "the plan and HR at once" |
| BR-6, AC-9 what a candidate gets | `mine` "these fields and no others", "each state in turn"; the two-company test |
| Withdrawn, turned down, switched off, paused, time passed | `times`, by those names; `mine` "gone once HR has decided", "through the private link" |
| Held is not booked, for every reader | `held`, the first two |
| AC-7 where HR decides | `times` "where HR decides everywhere"; every earlier interview test |
| AC-10 companies, phone, keyboard | `tests/integration/isolation.test.ts` (new actions and pages); browser, below |
| Going back | `tables` "going back"; `tests/integration/companies.test.ts` "undo restores release 1 exactly" |

| Check | Result |
|---|---|
| AC-3: 100 entering interview rounds in the same half minute | All 100 held in 5.5 s; 1,000 in about a minute over six rounds of work. No overlap, nobody over their five a day. 200 answers at once for 100 interviews: all 100 booked, in 0.6 s. On a laptop, 40 interviewers, 200 jobs, 20,000 applicants |
| Found by that measurement | Postgres spent half a second compiling a query that takes 5 ms, for each interviewer looked at; 100 people would have taken over four minutes. The app's connections now run without it |
| Speed of pages, same data | Dashboard 0.5 to 0.7 s, the waiting list 0.6 s, no interviewer free 0.13 s, every other page 12 to 50 ms |
| Browser, 1360 and 375 px | Nothing scrolls sideways, no error in the console. Hours given, and a wrong one refused; yes, another time and "I can't take this one", by keyboard, which stays with the answer; didn't come; a candidate's answer signed in and by link; round page; both dashboard lists; the plan's settings |
| Type check, lint, build, schema against migrations | Clean |
| All tests, on the final code | 1,362 of 1,362 pass |
| Rehearsal on a copy of live (backup of 2026-12-30 17:25, 91 tables, 53,331 rows, no way to the internet) | One new table, no old row changed, the pages answer. No interview on it, so no old overlap can stop the change. Held times given back, release 21 on the new database, undo, and release 22 again all work |

Not tested: a real phone, a screen reader, and booking through Google (not connected).

Live, 2026-12-31: backup of 94 tables first; no interview on live, so no overlap. The migration ran, `InterviewHours` is locked, both overlap rules stand; 53,338 rows, none changed. The sign-in page answered 200 in all 45 tries during the deploy. Not tried signed in on live.
