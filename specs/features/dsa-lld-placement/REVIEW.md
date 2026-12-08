# REVIEW: dsa-lld-placement

Self-review, 2026-12-07. Three server pages, read-only queries, no schema or engine change.
- Auth unchanged: `requireRole(...HIRING_ROLES)` and `isHiringAdmin` still gate both pages.
- Inputs: `cat` is checked with `isDsaSection` before use; `t` only applies when it is 1–3; `subject=dsa`
  is a fixed string. An unknown aptitude `cat` still errors as it did before (pre-existing, not widened).
- Two extra `groupBy` queries on the indexed `(dsaVariant, dsaSection, active)` columns; pages stay fast.
- The DSA + LLD card on Subjects is read-only by design (it is not a Subject row).
