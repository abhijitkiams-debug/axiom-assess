# REVIEW: dsa-lld-bank

Self-review, 2026-12-07.
- Correctness: every DSA answer is computed in TypeScript and confirmed by running the Python shown (2,000/2,000). LLD answers come from curated concept tables; pairs that experts could argue (LSP/ISP, OCP/SRP, DIP/OCP, Strategy vs State/Command/Template Method, Factory/Builder, Decorator/Adapter) never appear as options together. LLD traces (state machine, LRU, rate limiter) are computed.
- Variety: Medium 16 templates, Hard 18, LLD 13. Some templates (bound-fill-line, loop-complexity, multiplicity, responsibility-owner) vary mostly by wording and domain, so concepts repeat; no two questions are identical.
- Safety: seed is insert-only on `DSAG-` codes and skips once 3,000 exist; generation runs only on a database that lacks them. No schema change.
- Not done: no human read of all 3,000. A sample per template was read; spot answers checked by hand.
