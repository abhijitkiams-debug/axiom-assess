# ADR-020: One table of pages, and one list of what waits

- Status: Accepted
- Date: 2027-01-02

## Context
Axiom has more than a hundred pages. The console menu, the employee's tabs, the setup pages and the counts beside them each keep their own list. Search, Settings, New and the Inbox (specs/features/easy-to-use) would add four more, and every list can disagree with who may really open a page.

## Options Considered
1. **Each view keeps its own list.** Nothing to move. Seven lists to keep in step, and search is the one where a mistake shows something it shouldn't.
2. **Read the rules from the pages themselves.** Never wrong. But a page decides by running, so every menu would have to run every page.
3. **One table in code, checked by tests against the pages.** One place to add a page. The rule stands twice, in the table and on the page, and a test holds them together.
4. **A table in the database, for the Inbox as well.** Fast counts. But every feature would have to write to it at the right moment, and a missed one leaves something waiting that nobody sees.

## Decision
Option 3 for pages. The Inbox is worked out when it is read, from the functions that already say what waits (so not option 4).

Every page keeps its own check. The table only shows the way.

## Consequences
- A new page isn't finished until it is in the table, or named as reached from another. A test says so.
- A new thing that waits for somebody is added to the Inbox's sources, and is then counted everywhere.
- The Inbox costs as much as its sources. If it gets slow with many more people, option 4 is the next step.
