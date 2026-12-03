# FEATURE SPECIFICATION

Status: Done
<!-- Set to "Status: Approved" only after the human approves this spec.
     Code edits are blocked until then. Set "Status: Done" when shipped. -->

## 1. Feature Name
People (phase 2 of campus hiring): HR, Interviewer and Viewer roles, internal comments, candidate profiles with resume pre-fill.

## 2. Problem
Only the Super Admin can work on hiring today. That one role also holds the SMTP and AI keys, so every HR person who needs access gets full control of the platform. Interviewers and hiring managers have no way in, and no way to leave notes on a candidate. Candidate profiles hold only name, roll number, college, department and batch, so HR can't see skills or experience next to test results.

## 3. User Story
As HR, I want to give interviewers and hiring managers access only to the assessments they work on, so that they can review candidates and leave notes without seeing anything else.
As an Interviewer or Viewer, I want to see a candidate's results and profile and read and add internal comments, so that the team can decide together.
As a student, I want to upload my resume and have my profile filled in from it, so that I don't type everything twice.

## 4. Scope
### In Scope
- A new HR role. HR takes over day-to-day hiring work from the Super Admin.
- New Interviewer and Viewer roles, scoped to the assessments they are added to.
- Staff user management by the Super Admin.
- Candidate profile: resume upload, AI pre-fill, and editable fields.
- Internal comments on a candidate.
### Out of Scope
- Openings, pipeline stages, interview slots, calendar invites, ratings and Hold/Hire/Reject decisions. These belong to phase 3.
- Comments visible to candidates or College Admins.
- Resume search or keyword filtering across candidates.
- Self-registration of off-campus applicants.

## 5. Functional Requirements
### Roles and access
FR-001: New roles HR, INTERVIEWER and VIEWER join SUPER_ADMIN, COLLEGE_ADMIN and CANDIDATE.
FR-002: Super Admin only:
- platform settings (base URL, SMTP, AI);
- colleges;
- staff user management (create, deactivate and change role for HR, Interviewer, Viewer and College Admin users).
The Super Admin can also do everything HR can.
FR-003: HR can do everything the Super Admin does in phase 1 except FR-002:
- students: import, credentials, send;
- subjects, questions and AI drafting;
- assessments and assignments;
- results, exports and analytics;
- proctoring review.
FR-004: HR adds and removes Interviewers and Viewers on an assessment (assessment "team").
FR-005: Interviewers and Viewers see only:
- the assessments they are on;
- those assessments' results and rankings;
- the profiles of candidates assigned to those assessments.
They can read and add comments on those candidates. Everything they see is read-only: no editing tests, questions, students or results, no exports, and no question text. They never see a candidate's email; they do see the phone number on the profile (user decisions, 2026-12-03/04).
FR-006: In phase 2, Interviewer and Viewer differ only in their label. Phase 3 adds interviewer-only actions (slots, feedback).
FR-007: Every staff page shows only what the role allows. Hidden navigation is never the only guard: the server checks the role and the assessment team on every page, action and API route.

### Candidate profile
FR-008: A candidate has a profile with:
- phone;
- links (LinkedIn, GitHub, portfolio; up to 5 URLs);
- education (up to 5 entries: institution, degree, field, start year, end year, score);
- experience (up to 10 entries: organisation, title, start, end, description);
- skills (up to 50 short tags);
- a free-text summary of up to 1,000 characters.
FR-009: The candidate uploads one resume (PDF or DOCX, 5 MB max). A new upload replaces the old one. The candidate can download their own resume.
FR-010: When AI is on, uploading a resume extracts suggested values for the FR-008 fields. The candidate sees the suggestions next to the current values, edits them, and saves. Nothing is saved without the candidate confirming.
FR-011: When AI is off, or extraction fails, the upload still succeeds. The candidate fills the fields by hand and sees a plain message saying why there are no suggestions.
FR-012: HR, and Interviewers and Viewers on one of the candidate's assessments, can view the profile and download the resume. College Admins can view the profile of their own college's students, but not the resume or comments.

### Comments
FR-013: Each candidate has one internal comment thread. A comment has an author, a time and text (1 to 2,000 characters). It can optionally be tagged to one of the candidate's attempts.
FR-014: Comments are shown, newest first, on the candidate profile and on the attempt detail page (that attempt's tagged comments).
FR-015: Authors can edit or delete their own comments for 15 minutes; after that they are fixed. HR can delete any comment. Edited comments show "edited".
FR-016: Comments are never shown to candidates or College Admins, and never included in exports.

## 6. Business Rules
BR-001: Staff roles (HR, Interviewer, Viewer) are not tied to a college. College Admins stay limited to their own college.
BR-002: An Interviewer or Viewer who is removed from an assessment immediately loses access to it, and to candidates who are on no other assessment of theirs. Their comments stay, with their name.
BR-003: Deactivating a staff user blocks sign-in. Their comments remain.
BR-004: Resume files are private. They are only served through an authorized route, never from a public URL. The file type is checked from its content, not only its extension.
BR-005: Resume text sent to the AI is untrusted. It goes only in the user message, and the output is validated against the profile schema before it is shown.
BR-006: Every new or changed server action checks the role and writes an audit entry. Audit metadata holds no resume text and no comment text.
BR-007: Existing Super Admin accounts keep working unchanged. The demo seed adds one HR, one Interviewer and one Viewer.

## 7. User Journey
1. The Super Admin creates an HR user and an Interviewer.
2. HR builds an assessment, assigns students, and adds the Interviewer to the assessment's team.
3. A student signs in, uploads their resume, reviews the AI suggestions, fixes two skills, and saves the profile.
4. The student takes the test. The Interviewer signs in, sees only that assessment, opens the student's result and profile, downloads the resume, and adds a comment tagged to the attempt.
5. HR reads the comment on the candidate profile. The College Admin sees the profile fields but no resume and no comments.

## 8. Edge Cases
- A resume that is empty, scanned (image only), password-protected or corrupt: the upload is stored, no suggestions are offered, and a clear message is shown.
- A file renamed to .pdf that isn't a PDF: rejected.
- A file over 5 MB: rejected before reading.
- An AI timeout or error: the upload succeeds without suggestions.
- A candidate uploads twice quickly: the last upload wins, and the old file is removed.
- An Interviewer opens a candidate or assessment URL they aren't on: 404.
- A staff user is removed from a team while viewing: the next request is refused.
- A comment edit after 15 minutes: refused.
- A deleted author: comments show "former user".
- A Viewer on two assessments that share a candidate sees one profile with one comment thread.
- Upload and comment rate limits per user.

## 9. Data Requirements
- Role enum: add HR, INTERVIEWER and VIEWER.
- AssessmentMember: assessmentId, userId, addedById, createdAt. Unique on (assessmentId, userId).
- CandidateProfile: 1:1 with User. Holds phone, links, education, experience, skills, summary, resume file reference, original name, mime type, size, uploadedAt and updatedAt.
- Resume file storage: chosen in DESIGN. It must be private and survive container rebuilds.
- Comment: id, candidateId, authorId, attemptId (optional), text, createdAt, editedAt, deletedAt (soft delete). Indexed by candidateId and createdAt.
- All changes are additive, per ADR-001.

## 10. API Requirements
- Server actions:
  - staff users (Super Admin);
  - assessment team add/remove (HR);
  - profile save (candidate);
  - resume upload and extract (candidate);
  - comment add, edit and delete.
- GET /api/resume/[userId]: streams the file. Allowed for the owner, HR, Super Admin, and team members who can see the candidate. Responds with no-store and Content-Disposition: attachment.
- Errors use the existing `{ error }` shape. An unauthorized page or route returns 404.

## 11. Acceptance Criteria
AC-001: The Super Admin creates HR, Interviewer and Viewer users. HR cannot open Settings, Colleges or staff user management (404) but can do every phase 1 HR task.
AC-002: An existing Super Admin and the phase 1 journeys work unchanged.
AC-003: An Interviewer added to assessment A sees A's results and candidates, and gets a 404 for assessment B, B-only candidates, question pages, exports and edits.
AC-004: Removing the Interviewer from A removes access on the next request.
AC-005: A student uploads a PDF resume with AI on. Suggestions appear, and only confirmed values are saved.
AC-006: With AI off, the upload succeeds and the profile is filled by hand.
AC-007: A fake PDF, a file over 5 MB, and a corrupt file are each handled as in §8.
AC-008: HR and team members download the resume. A College Admin, another student and a non-team Interviewer cannot (404).
AC-009: Comments: add, tag to an attempt, and edit within 15 minutes (refused after). HR deletes any comment. They are visible to staff, invisible to the candidate and the College Admin, and absent from exports.
AC-010: The audit log shows staff, team, profile and comment actions without resume or comment text.
AC-011: npm test, typecheck, lint and build pass, and a fresh docker compose seed has the new demo users.

## 12. Non-Functional Requirements
- Performance: profile and comment pages load in under 1 s with 200 comments. AI extraction times out at 60 s.
- Reliability: resumes survive container rebuilds.
- Security: server-side role and team checks everywhere; private resume storage; rate limits on upload, extraction and comments.
- Accessibility: labelled inputs, keyboard-usable suggestion review.
- Scalability: thousands of candidates per assessment. The team check is one indexed query.

## 13. Dependencies
- Phase 1 (assessment operations) is done.
- AI provider settings (phase 1).
- Text extraction from PDF and DOCX needs a library, chosen in DESIGN, with the user's OK for a new dependency.

## 14. Open Questions
- Resume storage location (DB, or a Docker volume): decided in DESIGN.
- Should Interviewers and Viewers see each other's comments before writing their own? Phase 3 hides interview feedback until a person submits theirs. Phase 2 comments are open to the whole team.

## 15. Definition of Done
Every acceptance criterion is verified, by test or by hand in a browser, and recorded in TESTS.md. REVIEW.md holds the code and security review.
