# PLAN: dsa-lld-bank
1. Types + builder + unit test with stub families (TDD on slot/variant/letter math).
2. Three family files in parallel (independent; same contract), each self-checked with python3.
3. Wire builder to real families; full-bank unit test; Python verification script.
4. Seed, Question Bank filter, DSA view pagination.
5. Checks, throwaway stack: counts, idempotent seed, distinct papers, page timing, phase-1 regression.
