# Changelog

All notable changes to this project. Newest first. Format: Keep a Changelog.

## [Unreleased]
### Added
- People (phase 2): HR, Interviewer and Viewer roles. HR runs day-to-day hiring; platform settings, colleges and staff users stay with the Super Admin, who manages staff users on the Users page.
- Assessment teams: HR adds Interviewers and Viewers to an assessment; they get a read-only view of that assessment's results and candidates, nothing else.
- Candidate profile (phone, links, education, experience, skills, summary) and resume upload (PDF or DOCX, 5 MB). With AI on, the resume pre-fills suggested profile values for the candidate to confirm.
- Console candidate page with profile, resume download and attempts.
- Internal staff comments on a candidate, optionally tagged to an attempt; editable for 15 minutes; HR can delete any. Never shown to candidates or College Admins, never exported.
- Demo seed: `hr@axiom.test`, `interviewer@axiom.test` (on the "National Reasoning Aptitude Test — Winter 2026" team) and `viewer@axiom.test`, added only when the seed builds the demo data; listed on the login page's demo accounts.
- New dependency: `unpdf` (MIT) for PDF text extraction.
- Assessment operations (phase 1): bulk student upload from .xlsx or .csv with generated login IDs (`COLLEGECODE-ROLL`) and temporary passwords; students without an email can sign in with their login ID.
- Credentials delivery: download as .xlsx, or email each student, or email the college placement contact one sheet. Retry sends only failed rows. Mailpit dev profile (`docker compose --profile dev up`).
- Subjects with their own marking and pass mark; subject question upload from .xlsx or .csv; AI difficulty rating for blank rows.
- Mixed assessments (IQ plus subjects with an IQ weight); per-subject results, combined score and ranking, and export columns.
- AI provider settings (Claude, OpenAI-compatible, self-hosted) with test connection; AI drafting for subject questions.
- Encrypted settings store for SMTP and AI secrets (`SETTINGS_KEY`).
- Demo seed: login IDs for demo students and an "Aptitude" subject with 20 questions.
### Changed
- Most phase 1 Super Admin pages and actions also allow HR. The results export returns 404 (was 403) to roles that may not export.
- Container needs Node >= 22.18 (the resume worker relies on built-in TypeScript type stripping); the image uses node:22.
- Sign-in takes an email or a login ID. `User.email` is now optional.
- College codes must match `^[A-Z0-9]{2,12}$`.
- IQ question count, correct count and accuracy now cover IQ questions only.
- Results CSV export has a new "Login ID" column (third column); anything reading it by position needs updating.
- Candidates' answer review no longer shows subject questions (BR-008); IQ questions are shown as before.
- A signed-in user on a page their role may not open now gets a 404 (was a redirect to `/login?error=forbidden`).
- `createAdmin` was replaced by `createStaffUser` (any staff role), and the "Administrators" nav item is now "Users".
### Fixed
### Removed
