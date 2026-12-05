# SPEC: data-cleanup

Status: Done (2026-12-05)
<!-- "Status: Approved" only after the human approves. -->

## 1. Feature Name
Proctoring auto-delete, and deleting an assessment or a candidate.

## 2. Problem
Camera snapshots and ID photos are stored in the database as images, so it keeps growing. There is also no way to remove an assessment or a candidate that should not be there.

## 3. User Story
As the Super Admin, I set how long proctoring data is kept, so the database stays small without anyone cleaning it by hand.
As the Super Admin, I can delete an assessment or a candidate, everything under it included.

## 4. Scope
### In Scope
- A platform setting: keep proctoring data for N days after a test ends, or Off.
- Automatic deletion once a day, plus "Delete now".
- Delete an assessment; delete a candidate.
### Out of Scope
- Per-assessment retention. Deleting staff users (they are deactivated, as today). Deleting colleges. Undo or a recycle bin. Shrinking the database file on disk (Postgres reuses freed space; it does not hand it back to the host).

## 5. Functional Requirements
- FR-1 Settings → "Proctoring data" (Super Admin only): Off (default), 7, 30, 60, 90, 180 or 365 days after a test ends.
- FR-2 Once a day, for every attempt that ended more than N days ago, delete: its proctoring flags (ProctorEvent rows, with their snapshots) and its ID photo. Mark the attempt "proctoring data deleted on <date>".
- FR-3 "Delete now" on the same screen shows how many tests and about how much space it will free, then deletes on confirm.
- FR-4 Kept after the purge: scores, results, ranks, certificates, the integrity score and flag count already on the attempt, comments.
- FR-5 Screens that show flags or the ID photo (Proctoring Review, candidate and result pages) say "Proctoring data deleted on <date> (kept N days)" instead of looking empty.
- FR-6 Delete assessment (Super Admin only), from the assessment page. A confirm box lists what goes (attempts, results, certificates, flags, photos) with counts; the admin types the assessment name to enable Delete.
- FR-7 Delete candidate (Super Admin only), from the candidate page. Same confirm box; the admin types the candidate's login ID. Removes their attempts, results, certificates, flags, photos, profile, resume, comments about them, and their email log rows.
- FR-8 Every purge and delete writes an AuditLog entry (who, what, counts; no personal data).

## 6. Business Rules
- BR-1 A test "ends" when it is submitted, timed out or terminated. Tests in progress are never purged.
- BR-2 An assessment or candidate with a test in progress right now cannot be deleted ("Wait until the test ends").
- BR-3 Only CANDIDATE users are deleted this way; staff stay deactivate-only.
- BR-4 Deletes are permanent. A deleted certificate's verify link shows "not found".

## 7. User Journey
Super Admin → Settings → Proctoring data → picks 90 days → Save. From then on, data older than 90 days is removed daily. "Delete now" runs it at once.
Super Admin → an assessment (or candidate) → Delete → reads the counts → types the name → Delete → back to the list with "Deleted".

## 8. Edge Cases
- Retention shortened (90 → 30): the next run removes the extra older data.
- Turned Off: nothing more is deleted; already deleted data stays gone.
- Two runs at once (two server instances, or Delete now during the daily run): deleting twice is harmless.
- Flags still unreviewed when their time is up: deleted anyway; the screen for Delete now says how many unreviewed flags it will remove.
- HR or College Admin opens a delete URL or action: refused on the server.

## 9. Data Requirements
Attempt gains `proctorPurgedAt DateTime?` (additive, applied by the existing `db push`). Retention stored in the existing Setting table. No other schema change.

## 10. API Requirements
Server actions only: save retention, delete now, delete assessment, delete candidate. Each checks Super Admin on the server.

## 11. Acceptance Criteria
- AC-1 With 30 days set, an attempt that ended 31 days ago loses its flags and ID photo; one that ended 29 days ago, and one in progress, keep theirs.
- AC-2 Its score, rank, certificate, integrity score and flag count are unchanged; its screens show "Proctoring data deleted on …".
- AC-3 Off deletes nothing.
- AC-4 Delete now shows counts first and deletes only on confirm.
- AC-5 Deleting an assessment removes it and everything under it; other assessments are untouched.
- AC-6 Deleting a candidate removes them and everything under them; other candidates are untouched.
- AC-7 Delete is refused while a test is in progress, for anyone but the Super Admin, and until the name or login ID is typed exactly.
- AC-8 Each purge and delete is in the audit log.

## 12. Non-Functional Requirements
The daily run works in batches so a large purge does not lock the database or slow tests in progress.

## 13. Dependencies
Existing cascades in prisma/schema.prisma (Attempt, ProctorEvent, AssessmentAssignment, AssessmentMember, CandidateProfile, ResumeFile, Comment).

## 14. Open Questions
None.

## 15. Definition of Done
ACs verified on a throwaway stack, tests and checks green, docs (DATA_MODEL, SECURITY_REVIEW) and CHANGELOG updated.
