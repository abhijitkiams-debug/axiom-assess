# DESIGN: dsa-lld-placement

No schema, API or engine change. Two server pages read the same tables with new `where` clauses.

## Question Bank (`src/app/console/questions/page.tsx`)
- `cat`: an aptitude category, as today, or a DSA section key (`MEDIUM_DSA`, `HARD_DSA`, `LLD`) →
  `{ dsaSection }`. The keys don't collide with category names.
- `t` (new): `1`–`3` → `{ dsaVariant: t }`. With an aptitude `cat` the two clauses together match nothing,
  which is the intended "shows nothing".
- `subject`: a Subject id, as today, or `dsa` → `{ dsaVariant: { not: null } }`.
- `dsa` (old): still parsed as before (FR-7); spread first so the new params win if both are given.
- Tiles: one extra `groupBy(["dsaSection"])` over active DSA rows; the header's domain count adds the
  sections that have questions.
- Unknown values: invalid `t` ignored; invalid `cat` keeps today's behaviour.

## Subjects (`src/app/console/subjects/page.tsx`)
- One extra `groupBy(["dsaSection"])` over active rows; render a read-only card at the end of the
  subject list (the list shows even with no real subjects).

## DSA view (`src/app/console/questions/dsa/page.tsx`)
- "Filter in Question Bank →" link becomes `?cat=<SECTION>&t=<v>`.

Security: unchanged (`requireRole(...HIRING_ROLES)` / `isHiringAdmin`); params validated as above.
