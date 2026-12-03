# Changelog

All notable changes to this project. Newest first. Format: Keep a Changelog.

## [Unreleased]
### Added
- Assessment operations (phase 1): bulk student upload from .xlsx or .csv with generated login IDs (`COLLEGECODE-ROLL`) and temporary passwords; students without an email can sign in with their login ID.
- Credentials delivery: download as .xlsx, or email each student, or email the college placement contact one sheet. Retry sends only failed rows. Mailpit dev profile (`docker compose --profile dev up`).
- Subjects with their own marking and pass mark; subject question upload from .xlsx or .csv; AI difficulty rating for blank rows.
- Mixed assessments (IQ plus subjects with an IQ weight); per-subject results, combined score and ranking, and export columns.
- AI provider settings (Claude, OpenAI-compatible, self-hosted) with test connection; AI drafting for subject questions.
- Encrypted settings store for SMTP and AI secrets (`SETTINGS_KEY`).
- Demo seed: login IDs for demo students and an "Aptitude" subject with 20 questions.
### Changed
- Sign-in takes an email or a login ID. `User.email` is now optional.
- College codes must match `^[A-Z0-9]{2,12}$`.
- IQ question count, correct count and accuracy now cover IQ questions only.
- Results CSV export has a new "Login ID" column (third column); anything reading it by position needs updating.
- Candidates' answer review no longer shows subject questions (BR-008); IQ questions are shown as before.
### Fixed
### Removed
