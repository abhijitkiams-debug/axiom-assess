# SPEC: dsa-lld

Status: Done (2026-12-07)
<!-- "Status: Approved" only after the human approves. -->

## 1. Feature Name
DSA + LLD assessment: three fixed test variants, persistent per-candidate variant, section scoring out of 100.

## 2. Problem
The platform only runs aptitude/IQ and subject MCQ tests. Hiring for engineering interns needs a DSA + LLD test where every candidate gets one of three equivalent papers, always the same one, scored 35 / 45 / 20.

## 3. User Stories
- As HR, I create a DSA + LLD assessment and give it to colleges/branches/batches or to named candidates.
- As a candidate, I sit the variant fixed for me, in three clear sections, and can't reach another variant.
- As an admin, I see the variants, their questions, who has which variant, completion, section scores and the score out of 100.

## 4. Scope
### In scope (this spec, phase 1)
- A new assessment type, DSA + LLD, next to the existing type.
- 3 variants × 3 sections × 6 questions = 54 questions, **multiple choice** (code reading, tracing, complexity, choosing or fixing an algorithm; LLD: OOP, SOLID, class and interface design, patterns). First drafts written by us, saved in the repo, editable in the Question Bank; HR can also add or replace them with the existing question import.
- Per-candidate variant, fixed once, kept forever.
- HR assigns the assessment to groups (as today) **and** to named candidates (new; works for every assessment type).
- Admin views listed in §5.
### Out of scope (phase 2, its own spec)
- Write-and-run coding questions. They need a sandboxed code runner (languages, hidden test cases, time and memory limits). The data model here leaves room for a question type `CODE` scored by test cases, so phase 2 can add coding questions into the same sections without changing scoring rules.

## 5. Functional Requirements
- FR-1 Assessment type: when creating an assessment, HR picks "Aptitude & subjects" (today's form, unchanged) or "DSA + LLD". DSA + LLD has no IQ mix or subject mix; it has duration, window, proctoring, certificates as today, and "questions per section" (1–6, default 6).
- FR-2 Variants: the bank holds DSA + LLD Test 1, 2 and 3. Each has three sections: Medium DSA (35 points), Hard DSA (45), LLD (20), each with its own pool of 6 questions. A question belongs to exactly one variant and section.
- FR-3 Variant is fixed per candidate, platform-wide (the same variant in every DSA + LLD assessment they take), and never changes once set:
  - HR adds a named candidate: HR picks Test 1, 2, 3 or Auto. A pick is saved at once (only if the candidate has none yet).
  - Otherwise (Auto, or reached through a group): set at the candidate's first login after a DSA + LLD assessment is open to them; if they are already signed in, the first time they open it. Auto uses a round-robin counter in the database, so variants stay even (1, 2, 3, 1, 2, 3…).
- FR-4 Paper: at start the server builds the paper only from the candidate's variant: N questions per section from that variant's pools (N = questions per section; all 6 by default → 18 questions), in section order. The browser never sends a variant or question set.
- FR-5 Test room: questions grouped under three headed sections (Medium DSA · 35 points, Hard DSA · 45, LLD · 20). Everything else as the current test room (timer, navigation, proctoring, autosave, resume after refresh).
- FR-6 Scoring on the server at submit/time-out: section score = section points × correct ÷ questions in that section (no negative marking), rounded to 2 decimals and capped at the section points; total = sum, capped at 100.
- FR-7 Results: candidate result shows the three section scores and the total out of 100. Admin results table for a DSA + LLD assessment shows Variant, Medium DSA, Hard DSA, LLD, Total /100, status, rank by total; export includes the same columns.
- FR-8 Admin, Question Bank → DSA + LLD: the three variants, each with its sections and questions (view, edit, deactivate as today), and the count of candidates fixed to each variant, with a list of them.
- FR-9 Assignments tab gains "Add candidates" (search by login ID / name; for DSA + LLD also the variant choice from FR-3) and a list of named candidates, removable while they haven't started.

## 6. Business Rules
- BR-1 A candidate has at most one variant (unique in the database); assigning is atomic, so two logins at once give one variant.
- BR-2 The variant never changes after it is set, by anyone. (Deleting the candidate removes it.)
- BR-3 Starting a test, saving answers and submitting accept only questions on the candidate's own paper; anything else is refused.
- BR-4 Existing aptitude and subject assessments behave exactly as today.
- BR-5 A DSA + LLD assessment can't be published unless every section of every variant has at least "questions per section" active questions.

## 7. User Journey
HR → New assessment → DSA + LLD → sets window and duration → Assignments: college NIT, branch CSE → publishes. Candidate signs in → variant fixed (say Test 2) → opens the test → 18 questions in three sections → submits → sees 35/45/20 split and total if results are published. HR → Results → Variant column, section scores, total, export.

## 8. Edge Cases
- Existing candidates after release: get a variant on their next login only if a DSA + LLD assessment is open to them.
- Several logins at once: one variant (BR-1). Refresh during the test: same paper (existing resume). Double submit: second one ignored (existing). Incomplete: auto-submitted at time-out and scored on what was answered (existing).
- Tampering with a question id or variant in requests: refused (BR-3, FR-4).
- Not enough active questions in a pool: publish blocked (BR-5); if questions are deactivated after publishing, start fails with a clear message instead of a short paper.
- Failure while assigning: nothing half-written (one statement); login still succeeds and the variant is set on first open.
- Candidate in a group and also named with a pick: the first one saved wins (BR-2).

## 9. Data Requirements (additive; `db push`)
- Assessment: `kind` (APTITUDE default, DSA_LLD), `perSection Int @default(6)`.
- Question: `dsaVariant Int?` (1–3), `dsaSection` (MEDIUM_DSA | HARD_DSA | LLD)?; index on (dsaVariant, dsaSection, active). Room for `type` (MCQ default, CODE later).
- `CandidateVariant` table: userId unique (FK, cascade), variant 1–3, how it was set (HR / AUTO), setAt, setBy. Round-robin counter in a Postgres sequence.
- `AssessmentCandidate` table: (assessmentId, userId) unique, FKs with cascade, addedBy, createdAt.
- Attempt: existing `subjectScores`/`combinedScore` hold section scores and the total; plus `variant Int?` copied at start so results never depend on later changes.

## 10. API Requirements
Server actions for HR (create/edit assessment type, add/remove named candidates with variant). Existing attempt APIs (start, answer, submit) extended on the server; no new public endpoint.

## 11. Acceptance Criteria
- AC-1 Three variants exist with 6/6/6 questions each (54); each question shows its variant and section in the Question Bank.
- AC-2 Ten candidates with Auto get variants 1,2,3,1,2,3,1,2,3,1; two concurrent logins by one candidate create one variant row.
- AC-3 A named candidate with "Test 2" sits Test 2; one already fixed to Test 1 keeps Test 1.
- AC-4 The paper has exactly 18 questions (6 per section) from the candidate's variant only, in section order; with "questions per section" 4, it has 12.
- AC-5 Answering a question id from another variant, or sending a variant in any request, changes nothing.
- AC-6 All correct = 35 / 45 / 20 / 100; half of Hard DSA correct and nothing else = 0 / 22.5 / 0 / 22.5; no answers = 0. Scores never exceed section points or 100.
- AC-7 Admin sees variant, section scores, total, status per candidate; export matches.
- AC-8 An existing aptitude assessment creates, runs and scores exactly as before (existing tests pass).
- AC-9 Publishing is blocked when a pool is short.

## 12. Non-Functional
Assignment in one atomic statement; starting a test stays under today's response time; no new dependency.

## 13. Dependencies
Existing assessment, attempt, scoring, assignment and question bank code.

## 14. Open Questions
None for phase 1. Phase 2 (coding questions + runner) gets its own spec.

## 15. Definition of Done
ACs checked on a throwaway stack; tests, typecheck, lint, build green; docs and CHANGELOG updated.
