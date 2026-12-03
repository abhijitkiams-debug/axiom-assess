# Glossary

Business terms and their exact meaning in this product. Use these words in
specs, code names and UI text.

| Term | Meaning | In code as |
|---|---|---|
| Super Admin | Runs the platform: settings (base URL, SMTP, AI), colleges and staff users, plus everything HR can do. | `Role.SUPER_ADMIN`, `isSuperAdmin` |
| HR | Runs day-to-day hiring: students, subjects, questions, assessments, assignments, results, exports, analytics, proctoring review, and assessment teams. No platform settings, colleges or staff users. | `Role.HR`; with Super Admin: `HIRING_ROLES`, `isHiringAdmin` |
| Interviewer | Staff user who sees, read-only, only the assessments they are on the team of, those results, and the profiles of those assessments' candidates; reads and adds comments. In phase 2 it differs from Viewer only in its label. | `Role.INTERVIEWER`; with Viewer: `TEAM_ROLES`, `isTeamRole` |
| Viewer | Same access as Interviewer in phase 2 (for example a hiring manager). | `Role.VIEWER` |
| College Admin | A college's placement cell. Sees only their own college's students and results; sees candidate profile fields but not resumes or comments. | `Role.COLLEGE_ADMIN`, `collegeScope` |
| Staff user | Any HR, Interviewer, Viewer or College Admin account managed by the Super Admin on the Users page. Staff roles other than College Admin have no college. | `STAFF_ROLES` (people-actions.ts) |
| Assessment team | The Interviewers and Viewers added to one assessment by HR. Membership is what gives a team role access to that assessment and its candidates. | `AssessmentMember`, `isTeamMember`, `teamAssessmentIds` |
| Candidate profile | A candidate's phone, links, education, experience, skills and summary. | `CandidateProfile`, `ProfileInput` |
| Resume | The one PDF or DOCX file a candidate uploads (5 MB max); a new upload replaces it. | `ResumeFile` |
| AI suggestions | Profile values the AI extracts from the resume; shown to the candidate to confirm, never saved on their own. | `suggestProfile` |
| Comment | An internal staff note on a candidate, optionally tagged to one attempt. Never shown to candidates or College Admins. | `Comment` |
| Candidate view | What a user may see of a candidate: `self`, `full` (profile, resume, comments), `fields` (profile only, College Admin) or none (404). | `CandidateView`, `candidateView`, `loadCandidateView` |
