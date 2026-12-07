# SPEC: DSA + LLD question bank, 3,000 generated questions (phase 2a)

Status: Done (2026-12-07)

## Problem
DSA + LLD tests draw from 54 hand-written questions: 6 per section per variant. Every candidate on
Test 1 sees the same 18 questions, so answers leak after the first sitting.

## Goal
Grow the bank to 3,000 more multiple-choice questions, 1,000 per section, generated from templates
whose answers are computed, so that two candidates on the same variant rarely share a paper.

## Decisions (from the user, 2026-12-07)
- Format: multiple choice now. Write-and-run coding problems are a later, separate spec (phase 2b).
- Source: templates with computed answers. No hand-written or AI-drafted text at this volume.
- Variants: keep Test 1, 2, 3 and the one-variant-per-candidate rule; each variant gets its own,
  larger pool and every paper draws from it.
- Split: 1,000 Medium DSA, 1,000 Hard DSA, 1,000 LLD.

## Scope
In: generators, seeding, paper draw from the larger pools, admin views that stay usable at this size,
a check that the code shown and the computed answer agree.
Out: coding problems and a code runner (2b); changing section points (35/45/20); more than 6
questions per section on a paper; AI drafting; changes to aptitude tests.

## Requirements
- FR-1 A deterministic generator (fixed seed) produces exactly 3,000 questions: 1,000 per section,
  split across Test 1, 2, 3 as evenly as possible (334/333/333 per section), with each template family
  spread evenly over the three variants.
- FR-2 Medium DSA templates cover at least: hashing, two pointers, sliding window, stacks/queues,
  binary search, linked lists, sorting, recursion, trees (traversals), complexity.
  Hard DSA templates cover at least: dynamic programming, shortest paths, BFS/DFS, topological order,
  heaps, binary search trees, union-find, backtracking, monotonic stack, greedy vs optimal.
  LLD templates cover at least: SOLID (each principle), composition vs inheritance, design patterns
  (Strategy, Observer, Factory, Singleton, Decorator, Adapter, State, Builder), relationships and
  multiplicity, and small system designs (parking lot, vending machine, library, elevator, cache).
- FR-3 Every DSA answer is computed by running the algorithm on the generated input. Code snippets
  are shown in Python; the generator computes the answer in TypeScript, and a verification script
  runs every Python snippet with `python3` and compares its output to the stored answer.
- FR-4 Every question has 4 options (a–d), exactly one correct, no duplicate option text, the correct
  letter spread evenly, a one-line explanation, and a code no other question has.
- FR-5 No two questions in the bank are the same: duplicates are detected by a signature
  (template + inputs) and regenerated.
- FR-6 The seed inserts the 3,000 on any database that lacks them, idempotent on code, on local,
  demo and production databases, without touching the 54 hand-written questions or any edits HR
  made in the bank.
- FR-7 A paper still has 6 per section by default (HR may set 1–6), drawn at random from the active
  questions of the candidate's variant and section, now hand-written and generated alike.
- FR-8 Question Bank → DSA + LLD shows per variant and section the count (active / total) and
  a page of questions at a time, not all 1,000; the main Question Bank can filter by DSA variant and
  section.

## Business rules
- BR-1 Phase 1 rules stand: one variant per candidate for good, scored on the server, total out of 100,
  DSA questions never shown in candidate review.
- BR-2 Generated questions are editable and can be turned off like any other; the publish check still
  blocks a test when any pool has fewer active questions than "questions per section".
- BR-3 Difficulty stays per section: Medium DSA 3, Hard DSA 5, LLD 2 (as in phase 1).

## Edge cases
- LLD varies less than DSA: concepts repeat with different domains and wording. Accepted; no two are
  identical (FR-5).
- Re-running the seed after HR edits a generated question keeps the edit (insert-only on code).
- A generator template that cannot find a unique question after many tries fails the build
  loudly instead of producing fewer than 3,000.

## Acceptance criteria
- AC-1 A fresh database holds 54 + 3,000 DSA + LLD questions; each variant × section has 333 or 334
  generated questions plus its 6 hand-written ones.
- AC-2 Unit tests: exact counts per section and variant, unique codes and signatures, 4 options a–d,
  one correct answer, answer letters spread within ±5% per section, every family in every variant.
- AC-3 The verification script runs every Python snippet and every one matches its stored answer.
- AC-4 Two candidates on the same variant get different papers (checked over 20 papers: no two equal).
- AC-5 Running the seed twice adds nothing the second time; an edited generated question keeps its edit.
- AC-6 The DSA + LLD view and the filtered Question Bank load within 1 s on the full bank and show counts.
- AC-7 Phase 1 checks still pass: variant assignment, scoring, publish check, aptitude tests unchanged.
