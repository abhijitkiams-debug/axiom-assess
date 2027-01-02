# Tests: the employee timeline, and field hiring without a switch (release 31)

Every person, letter and company in the tests is made up.

`story`, `documents`, `promotions`, `story-tables`, `field-lists` = `tests/integration/<name>.test.ts`; `promotion-letter` = `tests/unit/promotion-letter.test.ts`; `two` = `tests/integration/isolation.test.ts`.

| Criterion | Tested by |
|---|---|
| AC-1 everything once, in order | `story` "everything that happened" |
| AC-2 nothing anybody said about them | `story` "they read the same facts": each remark planted and searched for |
| AC-3 nothing HR could do is gone | The older tests of letters, probation, exits and history; the browser |
| AC-4 a plan shows on its day | `story` "what is planned is theirs on its day" |
| AC-5 the promotion letter | `promotion-letter`, `promotions` |
| AC-6, AC-7 added documents | `documents`, `story-tables` |
| AC-8 who gets nothing | `documents`, `promotions`; `two`: every new page, address and action |
| AC-9 what is missing | `documents` |
| AC-10 375 px, keyboard, states | Browser, below |
| AC-11 older tests, and release 30 on the new database | The whole suite; the rehearsal |
| Field hiring AC-1, AC-2 | `field-lists`, also three at the same moment |
| Field hiring AC-3, AC-4 | `mandates`, `papers`, `agent-setup`, `field-home`, `two`; `tests/unit/menu.test.ts` |

| Check | Result |
|---|---|
| Speed: 120 changes over ten years and 100 documents | 0.12 to 0.15 s, the first time 0.58 s. The limit is 1 s |
| Browser, 1280 and 375 px, by keyboard where it matters | HR: a promotion taken back and marked again; a document added, released, taken off; an empty form, a wrong file (what was typed is kept) and the same file twice refused; the change form's tick; the filter. The person: My record and My documents without one remark. An added document by its address: HR gets it, the person 404 before release, another employee 404. Nothing scrolls sideways |
| Found there and fixed | The focus fell to the top of the page after a promotion was marked or a document added or released: now it stays at the card, or goes to "Saved". Documents stood below a large empty space on a wide screen: now under Work, beside the timeline |
| Type check, lint, build | Clean |
| All tests, on the final code | 1,649 of 1,649 pass |
| Rehearsal on a copy of live (backup of 2027-01-01 22:12, no way to the internet) | `9p_story` ran in the start, which took 5 s; 53,340 rows, and the only difference is the new empty column on 7 changes. Undo works while unused and is refused once there is a promotion. Release 30 runs on the new database, used and unused, and changes nothing. Every page answers. Opening New mandate made the two job roles, their rounds and 36 states once. Afterwards only the order of cards and the focus on the record changed |
| Live settings, read only, 2027-01-02 | Nothing saved for field hiring, papers or the agent; no mandate; one employee |

Not tested: a real phone, Safari, Firefox, a screen reader. Nobody has used it signed in on live.
