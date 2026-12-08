# SPEC: DSA + LLD inside Domain and Subject

Status: Done (2026-12-08)

## Problem
DSA + LLD sits on its own in the admin: a separate "DSA + LLD" filter and page. The Domain tiles and
filter in the Question Bank list only the aptitude domains, and the Subjects page doesn't show it, so
HR can't find DSA + LLD where they look for everything else.

## Decisions (from the user, 2026-12-07)
- Show it there; don't change the data. DSA tests, papers, scoring, results and certificates stay as
  they are. DSA + LLD does not become a Subject row and can't be mixed into other assessments.
- On the Subjects side it appears once, as "DSA + LLD", with Medium DSA, Hard DSA and LLD as its sections.

## Scope
In: Question Bank page (`/console/questions`) and Subjects page (`/console/subjects`).
Out: schema, seed, the test engine, assessment forms, the question editor, AI draft, analytics,
results and certificates.

## Functional requirements
- FR-1 Domain tiles: after the 8 aptitude tiles, three more: Medium DSA, Hard DSA, LLD, each with its
  active count. Clicking one filters the bank to that section, across all three tests.
- FR-2 Domain filter: the dropdown gets a "DSA + LLD" group with Medium DSA, Hard DSA and LLD.
- FR-3 Test filter: the separate "DSA + LLD" dropdown becomes "Test" (Any, Test 1, Test 2, Test 3). It
  narrows to DSA + LLD questions of that test; with an aptitude domain picked it shows nothing.
- FR-4 Subject filter: the dropdown gets "DSA + LLD" (after the real subjects), showing all DSA + LLD
  questions.
- FR-5 Header line: "active across N domains" counts the three DSA sections too (11 when all have questions).
- FR-6 Subjects page: a "DSA + LLD" card, listed with the subjects, showing its active count, its three
  sections with counts, and "Open →" to `/console/questions/dsa`. No Deactivate button or edit form
  (it is not a Subject row); a note says each section is scored on its own in the DSA test.
- FR-7 Old links keep working: `?dsa=all`, `?dsa=<v>` and `?dsa=<v>:<SECTION>` still filter the same
  way. The DSA view's "Filter in Question Bank →" link moves to the new parameters.

## Business rules
- BR-1 Who sees it: unchanged (hiring admins only).
- BR-2 Unknown values in any filter parameter are ignored, as today.

## Acceptance criteria
- AC-1 Question Bank shows 11 domain tiles; Medium DSA shows 1,018 on a fresh seed (1,000 + 3 × 6);
  clicking it lists only Medium DSA questions.
- AC-2 Domain = LLD with Test = 2 lists 339 questions (333 + 6); Domain = Verbal with Test = 2 lists none.
- AC-3 Subject = DSA + LLD lists 3,054 questions.
- AC-4 Subjects page shows the DSA + LLD card with 3,054 active and the three section counts; its link
  opens the DSA view.
- AC-5 The DSA view's "Filter in Question Bank →" lands on the same questions as before.
- AC-6 Aptitude filters, real subjects, DSA tests and scoring are unchanged; unit tests, type check,
  lint and build pass.
