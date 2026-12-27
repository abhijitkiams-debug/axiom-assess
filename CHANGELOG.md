# Changelog

All notable changes to this project. Newest first. Format: Keep a Changelog.

## [Unreleased]
### Changed
- Railway deploy settings moved from `railway.json` to `.railway/railway.ts`, with the same values (specs/features/railway-iac).
- Database changes are applied as reviewed migrations instead of `prisma db push`; an existing database is adopted only if it matches the schema exactly. No data or schema change (specs/features/hrms-foundation, release 1; ADR-006).
- Every record is marked as belonging to our company (`companyId`), ready for companies to be kept apart. Nothing reads it yet. New tables `Company` and `SupportAccess` (specs/features/hrms-foundation, release 2; ADR-007).
- The site reads the database through a limited login that sees one company only, and refuses to start without that lock. Needs a new variable, `APP_DB_PASSWORD`. "Super Admin" now reads "Company Admin" (specs/features/hrms-foundation, release 3; ADR-007).
- Checking certificate codes is limited to 60 a minute per address.
### Fixed
- A crafted spreadsheet could use up the server's memory in any upload; such files are now refused or read safely (specs/features/hrms-foundation, release 6).
- College Admins no longer see HR's interview notes on a drive's round page or in its CSV (specs/features/hiring-drives).
- A deactivated or deleted user with an old session now lands on the login page instead of a redirect loop (specs/bugs/stale-session-loop).
- `SHOW_DEMO_ACCOUNTS` works in production builds; the login page renders per request (specs/bugs/login-demo-static).
- Rate limits use the real client address (Railway's `x-real-ip`, else the right-most `X-Forwarded-For`); changing or resetting a password signs out every other session. New column `User.passwordChangedAt` (specs/bugs/client-ip-session-revoke).
- Subject marks are fixed when an attempt starts; editing a subject mid-test no longer changes how running attempts are scored. New column `Attempt.subjectRules` (specs/bugs/subject-marks-live).
- Interviews: a cancelled interviewer no longer sees earlier rounds' scorecards; the scorecard opens when the interview starts (until then HR can still cancel or move it); a scorecard shows who wrote it; the student's trail shows the average rating. New column `Scorecard.authorId` (specs/bugs/interview-scorecard-gaps).
### Added
- Offers: HR makes an offer from a drive's Selected list, a candidate's page, or for someone hired outside a drive. The letter comes from a template or an uploaded PDF; salary is typed into the letter and kept nowhere else. A second person approves it. The candidate reads it, signs in Axiom with their name and password, and downloads the signed copy, or declines. HR can extend, change, withdraw, or record a signature made on paper. Letters are encrypted and every opening is logged (specs/features/offer-and-join, release 8).
- Everyone: HR can give an employee a sign-in, one at a time or up to 100 together with a file of one-time passwords; nothing is emailed, and it ends the day after their last day. Employees see their own record and correct their own contact details, managers see their team, and everyone has a directory of names, designations, departments, locations and work emails. HR can define groups by rule, and see the test results and scorecards of the candidate someone was hired from (specs/features/hrms-foundation, release 7).
- Import people: bring employees over from a spreadsheet, or an export of Keka, Darwinbox, greytHR or Zoho People (layouts from public documents, not yet checked against real exports). Match columns and words, see every problem by row, save all or nothing, undo, and compare totals on a check sheet. Past job changes come in a second file. Pay, bank and ID columns are never kept. Company Admin can export everyone in a form the importer reads back (specs/features/hrms-foundation, release 6).
- Employees: Company Admin, and HR whom Company Admin allows, keep a record per person with dated changes, corrections, history, "as of" any date, leaving and rehire, and a Structure page for legal entities, locations, departments, grades, designations and cost centres. HR sees nobody until Company Admin gives access on the Users page: everyone, or chosen legal entities and locations. Opening private details is logged (specs/features/hrms-foundation, release 5).
- Email students: "Email candidates" on a test's Assignments tab (test is open, for those who haven't started) and on a drive round (you're in round N); booking, moving or cancelling an interview emails the candidate unless HR unticks it. Pressing twice in the same hour emails no one twice. Set `MAILJET_API_KEY` and `MAILJET_SECRET_KEY` to send through Mailjet instead of SMTP (specs/features/notify-students).
- Interview scheduling: interviewers, HR and Super Admin connect their own Google Calendar once (Account → Google Calendar). On an interview round, HR books each student with an interviewer, date, IST time and length; the app refuses busy times and adds a Google Calendar event with a Meet link for both, and HR can reschedule or cancel. HR sets the round's scorecard criteria; the interviewer rates each 1-5, recommends Hire / No hire / Hold and writes feedback from My interviews. Later-round interviewers read earlier scorecards; HR sees the recommendation on the round page and the student's trail. HR's Pass / Fail still decides; Hold keeps the student Pending. Off unless GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and GOOGLE_REDIRECT_URI are set (specs/features/interview-scheduling).
- Hiring drives, the remaining spec items: "Select top N" on a test round; a "Share the selected list" card on the drive page; Department and Batch filters on the leaderboard and its CSV (which gains Department and Batch columns); sortable College comparison columns; and "Result changed after decision" on the round page and the student's drive trail when the attempt a decision was made on is invalidated, replaced or re-taken (specs/features/hiring-drives).
- Combined ranking (Results & Rankings): Super Admin and HR tick two or more tests and see one list of everyone who took them, ranked by percentile within their own test (then score, then name), with College, Test, Score, Percentile and Test takers; College, Branch, Batch and Role filters; CSV export. A student in two tests counts once, with the better result (specs/features/combined-ranking).
- Test link: on a test's Assignments tab, Super Admin and HR get "Copy link" for each assigned college (and one for named students). A student who opens it signs in if needed and lands on that test's start screen; a student of another college, or one not set for the test, sees "This link is for <College> students" with a Sign out button. The link grants nothing by itself (specs/features/test-link).
- Roles upload: Super Admin and HR can upload just `Roll number` and `Roles` (no `Name` column) in the usual student upload to replace existing students' job roles; nothing else changes, unknown roll numbers are skipped and listed, blank roles leave a student as is, and no student is added or removed (specs/features/roles-upload).
- Re-test: Super Admin and HR can let a student take a test again until a deadline they pick (up to 30 days), even after the test closes. From a test's Results tab, select Terminated, Invalidated, Finished or Did not start students in the new Re-test card, or use "Allow re-test" on one attempt. The old attempt is kept as history, labelled "Replaced by re-test", and stops counting in results, rankings, CSV and certificates; DSA + LLD re-tests draw the next variant; students mid-test are skipped (specs/features/retest).
- Hiring drives (Console → Drives): Super Admin and HR set up one drive per job role over one or more colleges, with ordered rounds (a test or an interview). Students of those colleges with the role join round 1; HR marks each round's students Shortlisted / Not shortlisted (tests) or Pass / Fail with a note (interviews), one at a time or in bulk, and only those moved on can open the next round's test. Tests in round 2 and later can't be assigned to colleges. Each round has an optional read-only share link listing the shortlisted students (name, college, roll no). A drive has a leaderboard (selected first, then furthest round, then average percentile; CSV export) and a college comparison; a student's page shows their trail through each drive. College Admins see their own college's part, read-only (specs/features/hiring-drives, Parts 2-4).
- Job roles: Super Admin and HR keep a list of roles (Candidates → Job roles); the student upload sheet takes `Roles` (several, `;`-separated) and `Resume link` columns; Candidates and test results filter by role and show a Roles column; the results CSV gains Roles; HR can upload a resume file or save a resume link on a student's page (specs/features/hiring-drives, Part 1).
- Candidates: "Delete selected" for Super Admin and HR deletes the selected students (or all matching, up to 5,000) with their results, after typing `DELETE <count>`; anyone mid-test is skipped (specs/features/bulk-student-delete).
- Candidates: "Select all" on the page, "Select all N matching" across pages, and "Reset passwords and download": one .xlsx of Name, College, Roll number, Login ID, Email and a fresh password for every selected student (specs/features/bulk-credentials-export). The credentials sheet gains a College column.
- DSA + LLD now sits inside Domain and Subject: Question Bank shows Medium DSA, Hard DSA and LLD as domain tiles and Domain options, "DSA + LLD" as a Subject option, and a Test 1/2/3 filter; the Subjects page lists DSA + LLD with its section counts (specs/features/dsa-lld-placement).
- DSA + LLD question bank grows by 3,000 generated multiple-choice questions (1,000 each for Medium DSA, Hard DSA and LLD; ~333 per section per variant), built from 47 templates with computed answers; every DSA snippet is checked by running it in Python (`npm run bank:verify-dsa`). Papers on the same variant now rarely share a question (specs/features/dsa-lld-bank).
- Question Bank: DSA + LLD filter by variant and section; the DSA + LLD view pages through each section with active counts.
- DSA + LLD tests (specs/features/dsa-lld): a new test type with three fixed variants (Test 1, 2, 3), each Medium DSA 35, Hard DSA 45 and Low-Level Design 20 points (6 multiple-choice questions per section, 54 seeded). A candidate gets one variant for good: HR's pick, or round robin at first login once a DSA test is open to them. Scored on the server, capped, total out of 100.
- Named candidates: HR can give any assessment to specific candidates by login ID or email, with or without a college (Assignments tab).
- Results, CSV export, candidate result and certificate show the variant, section scores and total; Question Bank → DSA + LLD shows each variant's questions and candidates. Question stems render ```code``` blocks.
- Proctoring data retention: the Super Admin chooses (Settings → Proctoring data) to delete flags, snapshots and ID photos 7–365 days after a test ends; runs daily, with "Delete now" (specs/features/data-cleanup).
- Super Admin can permanently delete an assessment or a candidate, with typed confirmation.
### Changed
- DSA + LLD tests are now 25 medium multiple-choice questions, 4 points each, out of 100. HR sets the DSA / LLD split (default 20 + 5); new tests default to 30 minutes. Hard DSA is no longer drawn. The medium bank gains 1,000 string and graph questions, Python-checked; every DSA + LLD assessment switches to the new format (specs/features/dsa-lld-25).
- The app now runs as several Node processes in one container (`WEB_CONCURRENCY`, default up to 4) with a set database pool (`DB_POOL_SIZE`); rate limits and the proctoring de-bounce are shared through Postgres, and background work runs once (specs/features/concurrent-load).
- Load test kept in `scripts/loadtest/` with a README and pass/fail targets.
### Fixed
- Candidates: Bulk import now sits at the top on screens narrower than 1280px instead of below the whole student list (specs/bugs/bulk-import-hidden).
- DSA + LLD test start no longer times out when hundreds of candidates start at once; the variant is assigned in one batch transaction (specs/features/concurrent-load).
- DSA + LLD test start no longer fails with an error for one candidate right after a deploy when several start at once (specs/bugs/dsa-variant-seq-race).
- Proctoring: a test window made smaller than the screen (half screen, Split View) is covered and counts as a strike like leaving the tab (warning 1, warning 2, then the test ends); a face partly out of the camera view is flagged after ~3 s and counts toward ending the test (specs/bugs/split-screen-half-face).
- Identity photo: taken from the live camera view (was a frozen frame from Setup), cropped instead of stretched, 480×360; a circle guides the face and "Take photo" waits until one face is inside it (specs/bugs/face-photo-stale).
### Added
- Landing page rewritten for companies, colleges and schools: one headline, three real questions anyone can try without an account, who it's for, why it's fair, and a "Run a free pilot" form (specs/features/landing-pilot).
- Pilot requests: the form saves to a new `PilotRequest` table (no IP stored; 5 per hour per IP; honeypot). The Super Admin sees them under Console → Pilot requests.
- Group results: an assessment's "Who takes this" picks colleges, branches and batches; every real college × branch × batch becomes a group. Options come from the college record plus the values its students have (case-insensitive, existing spelling kept).
- Group results: Results, the CSV export and Analytics filter by college, batch and branch ("Not set" included); Rank and Cohort percentile are computed within the filtered group, and the export file name carries the group. Unfiltered results are unchanged.
- Group results: "+ Add college" in the upload and assessment forms for Super Admin and HR; the upload screen asks for the college (the sheet's `college code` column is gone) and reports new branches and batches.
- Production deploy: `docker-compose.prod.yml` + `Caddyfile` (automatic HTTPS via Let's Encrypt, app and DB not published, required secrets checked at start, `restart: unless-stopped`) and `.env.production.example`. See docs/DEPLOYMENT.md.
- Production deploy: with `SEED_DEMO=0` the seed creates no demo data; on an empty database it creates one Super Admin from `ADMIN_EMAIL`/`ADMIN_PASSWORD` who must change the password at first sign-in.
- Proctoring gates: about 10 s of continuous sound raises a Medium `NOISE_SUSTAINED` flag (−5, counts toward auto-end) and repeats every further 10 s; the Low `NOISE` flag at about 3 s is unchanged.
- Proctoring gates: a 4 s amber warning banner (`role="alert"`) in the test room for face, camera, microphone and noise flags.
- Proctoring gates: tab-switch limit. The 1st and 2nd switches show "Warning 1 of 2" / "Warning 2 of 2"; the 3rd ends the attempt as Terminated ("Left the test tab 3 times"). The count is kept on the server from `TAB_HIDDEN` events, so a reload does not reset it.
- Proctoring gates: a High `FACE_DETECTION_UNAVAILABLE` flag (−10) with a snapshot when face detection is unavailable as the test room starts. It is recorded once per attempt; reloading the test page does not add another.
### Changed
- Copy voice (phase 1, candidate screens): every word a candidate sees is rewritten for hiring. Sign-in, home, rules and consent, setup check, test room, results, certificate check, emails and start errors now speak plainly, say "the hiring team" instead of "your institution", explain why each rule exists, and tell the candidate what happens next. The candidate's own bookmark is now "Mark for later". CSV headers, flag codes and API shapes are unchanged (specs/features/copy-voice).
### Fixed
- Sign out now lands on the login page on the live site, instead of a broken localhost address (specs/bugs/logout-redirect-localhost).
- Dropdowns: the arrow now sits inside the field instead of on its border (specs/bugs/select-arrow-spacing).
### Changed
- Group results: HR can create and edit colleges (deactivating stays with the Super Admin). College Admins can only target, upload to and filter their own college; the server ignores any other college posted.
- Group results: the "Add assignment" card is removed; assignments are set in the assessment form. A groups edit that drops students who haven't attempted asks for "Remove them". A College Admin can no longer narrow a platform-wide assessment to their branches (they can still Remove their college's row); accepted with the design approval on 2026-12-04.
- Group results: branch and batch match students without case everywhere (a test for "CSE" reaches students stored as "cse"); repeated filter params no longer error.
- Proctoring gates: on a webcam-proctored assessment the pre-check no longer passes the face check in brightness-only "basic mode"; it says face detection isn't available and Continue stays disabled.
- `POST /api/attempts/[id]/event`: `TAB_HIDDEN` responses carry `tabSwitches` and `warning`; `TAB_HIDDEN` is no longer throttled.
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
