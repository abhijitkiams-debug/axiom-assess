# FEATURE SPECIFICATION

Status: Done (2026-12-15, live on Railway)

## 1. Feature Name
DSA + LLD test: 25 medium questions, 4 points each, 30 minutes

## 2. Problem
A DSA + LLD paper today has three sections: Medium DSA (35 points), Hard DSA (45 points) and LLD (20 points).
Each section has 1 to 6 questions, so a paper has at most 18 questions. The owner wants a shorter, fairer test
with medium questions only, 25 per paper, 4 points each, out of 100, in 30 minutes.

## 3. User Story
As HR, I want every DSA + LLD test to be 25 medium MCQs worth 4 points each, with my choice of how many are DSA
and how many are LLD, so that every candidate gets a 100-point paper at one level of difficulty.

## 4. Scope
### In Scope
- Paper: exactly 25 MCQs, all medium. Two sections, DSA and LLD. Hard DSA is no longer used.
- HR picks the DSA count (0–25) when creating or editing the test. LLD gets the rest (25 − DSA).
- Scoring: 4 points per correct answer, no negative marking. Each section is capped at 4 × its count, the total at 100.
- Duration: a new DSA + LLD test starts at 30 minutes. HR can change it within the existing 5–300 limit.
- Existing DSA + LLD assessments, including ones already started, switch to the new format (owner's choice).
- Question bank: add medium DSA questions for **strings** and **graphs**, which the medium bank lacks today.
  Existing medium families cover arrays, linked lists, stacks, queues, trees, sorting, searching, recursion and
  complexity. LLD already covers SOLID, class relationships, design patterns and design scenarios.
- Results, CSV export, candidate result and certificate show the DSA and LLD sections (no Hard DSA).
### Out of Scope
- The timer and auto-submit at the deadline. They already exist: the attempt is auto-submitted as "Time expired"
  when time runs out, in the test room and on the server. They are checked, not rebuilt.
- Other test types, the three fixed variants (Test 1/2/3) and how a candidate gets their variant: all unchanged.
- Deleting Hard DSA questions from the bank: they stay stored and are not drawn.
- UI redesign: the existing screens keep their look; only fields and labels change.

## 5. Functional Requirements
FR-001: A DSA + LLD paper is 25 questions, all from the candidate's variant: N from medium DSA and 25 − N from LLD,
where N is the assessment's DSA count. Questions are shuffled within each section; DSA comes first.
FR-002: The assessment form for a DSA + LLD test asks "DSA questions" (0–25, default 20) and shows "LLD questions: 25 − N"
and "25 questions · 4 points each · 100 points". The "questions per section" field is removed.
FR-003: A new DSA + LLD assessment defaults to a 30-minute duration.
FR-004: Scoring gives 4 points per correct answer, caps each section at 4 × its question count and the total at 100.
FR-005: Publishing checks the bank: each variant needs at least N medium DSA and 25 − N active LLD questions,
as it does today for sections.
FR-006: Existing DSA + LLD assessments switch: their DSA count is set to 20, and the type and count lock rule
for started assessments still applies after that.
FR-007: The medium bank gains two families, strings and graphs. They are generated, answer-checked and
seeded like the existing families, about 333 new questions per variant between them. The Python checker
verifies the snippets.

## 6. Business Rules
BR-001: Every question is a single-answer MCQ with 4 options and exactly one correct answer, as all bank questions are.
BR-002: Every paper totals 100 points: 25 × 4.
BR-003: The DSA count can change only before any candidate has started the assessment, the same as today's rule.
BR-004: An attempt keeps the paper it was given. A finished attempt's recorded score is never recomputed.

## 7. User Journey
1. HR creates an assessment, picks "DSA + LLD", sets DSA questions to 18 (LLD shows 7) and keeps 30 minutes.
2. HR publishes. The bank check passes for all three variants.
3. A candidate starts the test and gets 18 DSA and 7 LLD questions from their variant, with a 30:00 timer.
4. The candidate answers 20 correctly. The score is 80 / 100, with DSA and LLD section scores shown.
5. If the timer reaches zero, the test submits itself and scores what was answered.

## 8. Edge Cases
- DSA count 0 or 25: the paper is all LLD or all DSA, and the other section is not shown.
- Count outside 0–25 or not a whole number: the form says "DSA questions must be a whole number from 0 to 25."
- An attempt in progress when this ships was given 18 old questions (up to 6 per section). It is scored at 4 points
  per correct answer, so its maximum is 72. This only affects attempts open at the moment of the deploy.
- Old finished results keep their recorded scores and sections (Hard DSA shows where it was recorded).
- Bank too small for a variant: publish is blocked with the shortfall, as today.

## 9. Data Requirements
- Assessment: the existing `perSection` field is replaced by the DSA count. Whether it is renamed or reused
  is decided in DESIGN.md; any schema change is recorded in docs/DATA_MODEL.md.
- Question: the new medium strings and graphs questions use the existing fields (`dsaVariant`, `dsaSection = MEDIUM_DSA`).

## 10. API Requirements
No new endpoints. The assessment create and edit actions accept the DSA count in place of questions per section.

## 11. Acceptance Criteria
AC-001: A new DSA + LLD assessment with DSA = 18 gives each candidate exactly 18 medium DSA and 7 LLD questions
from their variant, and no Hard DSA question.
AC-002: All 25 correct scores 100; 20 correct scores 80; each correct answer adds exactly 4 points.
AC-003: A new DSA + LLD assessment shows 30 minutes by default, and HR can save another value from 5 to 300.
AC-004: The test auto-submits when the timer ends, and the result counts only the answers given (existing behavior, re-checked).
AC-005: Existing DSA + LLD assessments show 25 questions (20 DSA + 5 LLD) after the change.
AC-006: The medium DSA bank has string and graph questions for every variant, and each one's answer passes the Python check.
AC-007: Results, CSV export, the result page and the certificate show DSA and LLD sections out of 4 × their counts, total out of 100.
AC-008: Unit tests, type check, lint and build pass; other test types are unchanged.

## 12. Non-Functional Requirements
- Performance: paper assembly stays two queries (one per section), within the concurrent-load targets.
- Security: no change to who can create or edit assessments.
- Accessibility: the new form field is labelled and keyboard usable, like the rest of the form.

## 13. Dependencies
specs/features/dsa-lld, dsa-lld-bank, dsa-lld-placement.

## Decisions (from the owner, 2026-12-08)
- Split: HR decides the DSA/LLD split when creating the test.
- Duration: default 30 minutes, HR can change it.
- Question count: always 25.
- Existing DSA + LLD assessments: all switch, including started ones.
