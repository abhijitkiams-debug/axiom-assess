# ADR-016: Roles a company makes are a new kind of account that opens nothing by itself

Status: Accepted, 2027-01-02 (specs/features/roles-and-users). Replaces ADR-003, except its rule on test teams. Extends ADR-013.

## Context
ADR-003 chose fixed roles over a table of permissions: three roles didn't need one. Now each customer wants its own, for campus, walk-in and experienced hiring. About 400 places check a role by name, in 92 console pages, 51 routes and some 320 actions.

## Decision
- **Today's roles stay in the code, unchanged.**
- **One new role word, `STAFF`**, for every company-made role. It is on no list.
- **A company-made role is a level for each module, and three ticks.** The modules are a list in the code.
- **Each place names its module** in the check it already has: `requireAccess(module, level, ...roles)`.
- **Reach belongs to the person** and is asked at the gates that exist: organisation, opening, mandate, place.
- **Approving isn't part of a role.**

## Why
- A forgotten place refuses. With a filter on HR it would show everything.
- Today's people go through the same check with the same names, so a comparison before and after can be exact.
- The list of modules is in the code because a module means something only where the code asks for it.

## What it costs
- Two systems side by side: names for the fixed roles, levels for the others.
- An older release doesn't know the word, so going back needs a script first.
- HR can't be changed, only copied.

## Alternatives rejected
- **HR with parts hidden.** Fails open (ADR-013).
- **All roles as levels, today's too.** Cleaner in the end, but every check changes its meaning at once, and a mistake reaches everyone on the first day. Possible later, role by role.
- **A permission for every action.** Some 320 ticks. Nobody would set them right.
- **A package for permissions.** The hard part is whose records, and that is in our queries.
