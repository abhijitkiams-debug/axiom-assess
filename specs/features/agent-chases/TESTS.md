# Tests: the agent chases (release 30)

Every person, number and company in the tests is made up. No message was sent to anybody.

`tables`, `who`, `setup`, `run`, `list`, `desk`, `reminders` = `tests/integration/agent-*.test.ts`; `words` = `tests/unit/agent-words.test.ts`; `two` = `tests/integration/isolation.test.ts`.

| Criterion | Tested by |
|---|---|
| AC-1 right day, person and sender, for each of the 15 kinds | `words` (the day before and the day, each kind), `who` (each kind; manager away, left, without a sign-in, none), `run` (weekends, holidays, leave, two time zones) |
| AC-2 equals the dashboard's line | `who` |
| AC-3 one message for five things, 2 working days, never a fourth | `run` |
| AC-4 a thing done is in no message | `list`, `run` |
| AC-5 nothing FR-C3 forbids | `words` (every text searched), `desk` (the log's tables), `two` |
| AC-6 no number that wasn't allowed | `list`, `reminders`; `two` "a message opens for its sender alone" |
| AC-7 Stop empties every list, the next run writes nothing | `setup`, `run`, `list` |
| AC-8 a made-up week changes only the agent's own records and the log | `run` |
| AC-9 twice at once writes once | `run`, `tables` |
| AC-10 nobody opens what isn't theirs | `list`, `desk`; `two`: every new page, address, action and table; `tests/unit/menu.test.ts`, `middleware.test.ts` |
| AC-11 private questions and harassment contacts appear nowhere | `words`: the help desk is none of the 15 kinds |
| AC-12 375 px, keyboard, states | Browser, below |
| AC-13 switched off, as before | The whole suite; the rehearsal |
| FR-D1 to D5 own number, no reminders, purge | `reminders` |
| Going back | `tables`; `companies.test.ts` "undo restores release 1 exactly" |

The tests of the tables were written before the migration but not seen to fail first.

| Check | Result |
|---|---|
| Speed: the whole run, 1,000 people, all 15 kinds | First day 3.9 s for 978 messages, later days 0.8 to 1.4 s. The limit is 30 s |
| Browser, 1280 and 375 px | A manager, HR, Company Admin and a candidate: To send, opening, Sent, Not now, wrong, a number given, a kind switched off, Stop. By keyboard: open, and Sent, with the focus going to the question and on to the next card. Nothing scrolls sideways, no error in the console |
| Found there and fixed | After one of several things was marked wrong the card stayed on that question. Two things of one kind read alike and couldn't be told apart: now chosen together |
| Browser again after the reviews' fixes, 375 px | Back and No keep the focus on the card. With copying blocked, the text is there to copy by hand and the question follows. A message nobody sent, given back: the page says so and keeps the focus |
| Type check, lint, build | Clean |
| All tests, on the final code | 1,622 of 1,622 pass. In the full run one failed: `isolation` still expected a number to open for somebody who isn't the person's manager. Corrected to the new rule, and that file passes, 30 of 30. Only that test changed after the run |
| Rehearsal on a copy of live (backup of 2027-01-01 11:03, no way to the internet) | `9o_agent` adds three locked, empty tables; 53,339 rows, none changed. Undo works while unused and is refused once there is something to lose. Release 26 runs on the new database and changes nothing. Every page answers, switched off and on. Switched on, the server's own clock ran it; on a made-up Monday at 9:30 it wrote one message, and not twice |
| Found there | The agent refuses to start on live until the company's name is saved: it is still "Our company". As meant |
| Live, 2027-01-01, not signed in | Deploy succeeded; the sign-in page answered 200 all 45 times during it. Three new locked, empty tables; 53,340 rows, every other table as before. New pages send to sign-in. Agent off |

Not tested: WhatsApp itself beyond its opening page, a real phone, a screen reader. Nobody has used it signed in on live.
