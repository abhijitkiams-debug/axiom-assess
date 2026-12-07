# DESIGN: dsa-lld

Reuse the subject machinery: a DSA section is scored like a subject. Paper items carry `s` = section key and `k` = frozen answer key, so `scorePaper` and `subjectScores` work unchanged; results pages and exports that already show subject columns show the three sections.

## Data (additive, `db push`)
- `enum AssessmentKind { APTITUDE DSA_LLD }`; Assessment `kind @default(APTITUDE)`, `perSection Int @default(6)`.
- `enum DsaSection { MEDIUM_DSA HARD_DSA LLD }`; Question `dsaVariant Int?`, `dsaSection DsaSection?`, `@@index([dsaVariant, dsaSection, active])`. A DSA question has no category and no subject.
- `CandidateVariant { id, userId @unique (FK cascade), variant Int, source VariantSource (HR|AUTO), setById String?, createdAt }`.
- `AssessmentCandidate { id, assessmentId (FK cascade), userId (FK cascade), addedById, createdAt, @@unique([assessmentId, userId]), @@index([userId]) }`.
- Attempt `variant Int?` (copied at start).
- Round robin: Postgres sequence `dsa_variant_seq` (created `IF NOT EXISTS` on first use); variant = (nextval − 1) mod 3 + 1.

## Rules (pure, `src/lib/engine/dsa.ts`, unit-tested)
`DSA_SECTIONS` (order, label, points 35/45/20), `variantFromSeq`, `dsaSubjects(items)` (per section: marksCorrect = points ÷ questions in that section, no negative), `finishDsaScores` (2 dp, cap at points; total capped at 100).

## Server (`src/lib/engine/dsa-server.ts`)
- `ensureVariant(userId, pick?)`: existing row wins; else `INSERT … ON CONFLICT ("userId") DO NOTHING` with the pick or the sequence; returns the stored variant. One statement, so concurrent logins create one row.
- `hasOpenDsa(userId)`: a published, unarchived, not-closed DSA assessment is open to them (group or named).
- `assembleDsaPaper(variant, perSection)`: per section in order, active questions of that variant, shuffled, take perSection; error if short.
- Login route: for candidates, `hasOpenDsa → ensureVariant`, errors logged, login never fails because of it.
- `assessmentsForCandidate`: groups OR named; candidates without a college can be named.
- `startOrResume`: DSA → ensureVariant, assembleDsaPaper, store `variant`. Answers/submit unchanged (already refuse questions not on the paper).
- `finalizeAttempt`: DSA → section subjects map, then `finishDsaScores`; `combinedScore` = total; IQ fields null.

## Admin
- Assessment form: type selector; DSA shows duration, window, proctoring, certificate, questions per section; questionCount = 3 × perSection, iqWeight 0, no mixes.
- Publish refuses a DSA assessment if any pool has fewer than perSection active questions.
- Assignments tab: "Named candidates" (login ID or email, variant Auto/1/2/3 for DSA), list, remove while not started.
- Results: Variant column for DSA; export adds Variant.
- Question Bank → "DSA + LLD": variants × sections with questions, candidates per variant.

## Content
`src/lib/bank/dsa-lld-questions.ts` (54 MCQs), inserted by the seed when missing (by code), so production gets them on deploy.

## Security
Variant and paper decided on the server only; nothing variant-related accepted from the browser; answer saving already checks the question is on the paper and the option on the question.
