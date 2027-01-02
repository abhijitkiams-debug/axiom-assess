# DATA_MODEL.md

## 1. Storage
PostgreSQL via Prisma 6. Schema: `prisma/schema.prisma`. The container entrypoint applies `prisma/migrations` (ADR-006), then a backfill fills login IDs for existing candidates. `loginId` and `email` are nullable. Notes below that mention `db push` describe how those changes shipped before migrations.

## 2. Entities
Existing entities (College, User, Question, Assessment, AssessmentAssignment, Attempt, ProctorEvent, AuditLog, Setting) are unchanged except for the fields below. Added by the assessment-operations feature:

### College (added fields)
| Field | Type | Required | Notes |
|---|---|---|---|
| placementContactName | String? | no | Receives the college credentials email |
| placementContactEmail | String? | no | Edited by HR, or by the Organisation Admin for their own college |

`code` must match `^[A-Z0-9]{2,12}$` for new and edited colleges (no "-": login IDs are `CODE-ROLL`, so a hyphen could make two colleges produce the same ID).

### Groups (group-results, 2026-12-04): no schema change
Branch is stored as `department` (User, College.departments, AssessmentAssignment.department). A college's branch and batch options are the union of its record (`College.departments` / `College.batches`) and the values its candidates have, de-duplicated ignoring case (the record's spelling wins) — `collegeGroups` in src/lib/groups-server.ts. Uploads store values in that existing spelling and append new ones to the record. An `AssessmentAssignment` row is one group (college × branch × batch); "" means All. Matching a candidate to an assignment or a filter compares branch and batch without case; "Not set" means null or "".

### User (changed / added)
| Field | Type | Required | Notes |
|---|---|---|---|
| email | String? | no (was required) | Still unique when present. Candidates may have none |
| loginId | String? | candidates (app-enforced) | Unique. `makeLoginId`: upper-case `COLLEGECODE-ROLL`, whitespace removed, never contains `@` |

Index added: `(collegeId, rollNumber)`.

### Subject (new)
| Field | Type | Required | Notes |
|---|---|---|---|
| id | String (cuid) | yes | |
| name | String | yes | Unique, 1-80 chars |
| description | String | yes | Default "" |
| marksCorrect | Float | yes | Default 1, > 0 |
| marksWrong | Float | yes | Default 0, deducted per wrong answer |
| passPercent | Float? | no | null = no pass mark |
| active | Boolean | yes | Default true |
| createdAt | DateTime | yes | |

### Question (changed)
| Field | Type | Required | Notes |
|---|---|---|---|
| category | QuestionCategory? | no (was required) | Exactly one of category / subjectId is set (app-enforced) |
| subjectId | String? | no | Relation to Subject |
| difficultySource | DifficultySource | yes | `AUTHOR` (default), `AI`, `DEFAULT` |

Index added: `(subjectId, difficulty, active)`. Option ids are lowercase `a`..`e`.

### Assessment (added fields)
| Field | Type | Notes |
|---|---|---|
| subjectMix | Json | `{ subjectId: count }`, default `{}` |
| iqWeight | Int | 0..100, default 50; subjects weight = 100 - iqWeight. Locked once attempts exist |

`questionCount` is the IQ part only; the candidate sees IQ count + subject counts.

### Attempt (added fields)
| Field | Type | Notes |
|---|---|---|
| subjectScores | Json? | `{ subjectId: { name, correct, wrong, unanswered, score, max, percent, passed } }` |
| combinedScore | Float? | FR-031a weighted score; used for ranking mixed tests |

Index added: `(assessmentId, combinedScore)`. Items for subject questions carry `s` (subject) and `k` (key) in the attempt's item list; IQ-only attempts are unchanged.

### EmailLog (new)
| Field | Type | Notes |
|---|---|---|
| kind | String | `credentials-student`, `credentials-college`, `test` |
| recipient, subject | String | |
| status | String | `sent` or `failed` |
| error | String? | Truncated to 300 chars. Never a body or password |
| actorId, userId, collegeId | String? | |
| batchKey | String? | Token IV; makes retries skip already-sent rows. Indexed |
| createdAt | DateTime | Also drives the 6,000 recipients/day/college cap |

### Setting (new keys)
Rows in the existing `Setting` table hold SMTP, AI provider and base URL settings. Secrets (SMTP password, AI key) are stored sealed with AES-GCM using `SETTINGS_KEY`, bound to a purpose.

### Added by the people feature (phase 2)

#### Role enum (added values)
`HR`, `INTERVIEWER`, `VIEWER` join `SUPER_ADMIN`, `COLLEGE_ADMIN`, `CANDIDATE`. Staff roles have no `collegeId` (BR-001). Access rules: ADR-003 and specs/features/people/DESIGN.md §3.

#### AssessmentMember (new): the assessment "team"
| Field | Type | Notes |
|---|---|---|
| id | String (cuid) | |
| assessmentId | String | Cascade on assessment delete |
| userId | String | A team-role user (INTERVIEWER or VIEWER), enforced when added. Memberships are removed when the user leaves a team role. Cascade on user delete |
| addedById | String? | Who added them (no FK) |
| createdAt | DateTime | |

Unique `(assessmentId, userId)`; index `(userId)` for the per-request team check.

#### CandidateProfile (new), 1:1 with User
| Field | Type | Notes |
|---|---|---|
| userId | String (PK) | Cascade on user delete |
| phone | String? | |
| summary | Text | Default "", max 1,000 chars (app) |
| links | Json | `string[]`, http(s) only, max 5 |
| education | Json | max 5 `{ institution, degree, field, startYear?, endYear?, score }` |
| experience | Json | max 10 `{ organisation, title, start, end, description }` |
| skills | Json | `string[]`, max 50 |
| updatedAt | DateTime | |

JSON fields are validated by `ProfileInput` (src/lib/profile.ts) on every write.

#### ResumeFile (new), 1:1 with User
Separate table so profile reads never load the bytes (ADR-004). Stored in Postgres, so it survives container rebuilds with the `pgdata` volume.
| Field | Type | Notes |
|---|---|---|
| userId | String (PK) | Cascade on user delete. One resume per candidate; an upload replaces it (upsert) |
| data | Bytes | The file, max 5 MB |
| kind | String | `pdf` or `docx`, from content sniffing |
| name | String | Original name, sanitised, max 120 |
| size | Int | |
| sha256 | String | |
| uploadedAt | DateTime | |

#### Comment (new)
| Field | Type | Notes |
|---|---|---|
| id | String (cuid) | |
| candidateId | String | Cascade on candidate delete |
| authorId | String? | SetNull on author delete: shown as "former user" |
| attemptId | String? | Optional tag to one of the candidate's attempts. SetNull on attempt delete |
| text | Text | 1-2,000 chars (app) |
| createdAt | DateTime | |
| editedAt | DateTime? | Set on edit; shows "edited" |
| deletedAt | DateTime? | Soft delete |

Indexes: `(candidateId, createdAt)`, `(attemptId)`.

### ProctorEvent types (proctoring gates)
No schema change: `ProctorEvent.type` is a string checked against `EVENT_RULES` in `src/lib/engine/config.ts`. Added types:

| Type | Severity | Penalty | Label |
|---|---|---|---|
| `NOISE_SUSTAINED` | MEDIUM | 5 | Sustained speech or noise for 10+ seconds |
| `FACE_DETECTION_UNAVAILABLE` | HIGH | 10 | Face detection unavailable during the test |

The tab-switch count has no column: it is the number of `TAB_HIDDEN` rows for the attempt, counted inside the `logEvent` transaction (the existing `(attemptId, createdAt)` index covers it). At `TAB_SWITCH_LIMIT` (3) the attempt is finalised as `TERMINATED` with `terminationReason` "Left the test tab 3 times". De-bounced events (same type within 10 s) write no row, so they are not counted.

### Attempt.proctorPurgedAt (data-cleanup, 2026-12-05)
`DateTime?`. Set when the retention setting deleted the attempt's ProctorEvents (with snapshots) and its `identityPhoto`. Retention lives in `Setting` key `retention` = `{ days: number | null, lastRun?: ISO }`.

### PilotRequest (new, landing-pilot, 2026-12-05)
| Field | Type | Required | Notes |
|---|---|---|---|
| id | String (cuid) | yes | |
| name | String | yes | 2–100 chars |
| email | String | yes | ≤200 chars |
| organisation | String | yes | 2–150 chars |
| orgType | OrgType (COMPANY, COLLEGE, SCHOOL, OTHER) | yes | |
| size | String? | no | ≤50 chars |
| note | String? (Text) | no | ≤1000 chars |
| createdAt | DateTime | yes | indexed |

Written by the public form on the home page (`src/app/pilot-actions.ts`); read only by the Company Admin at /console/pilots. No IP address is stored. Personal data (name, email).

### Employees (hrms-foundation release 5, live 2026-12-25)
Migration `4_people`. Every table has `companyId` and the lock.

| Table | Holds |
|---|---|
| `Employee` | Number (never changes, never reused), name, work email, `version` for two people editing at once, optional links to a user, a candidate and an import |
| `EmploymentPeriod` | Joined, notice from, last day, reason. A rehire adds one |
| `EmploymentChange` | One value of one field from one date: legal entity, location, department, grade, designation, cost centre, manager or employment type. Never rewritten; a correction adds a row pointing at the old one, whose `current` becomes false |
| `EmployeePrivate` | Personal email, phone, date of birth, address, emergency contact |
| `OrgItem` | The structure lists. Retired, never deleted |
| `EmployeeAccess` | Which HR user sees everyone, or which legal entities and locations |
| `ImportBatch`, `ImportMapping` | One import; the remembered column and word matches. In use from release 6 |
| `PeopleGroup` | A name and its rules (department, location, legal entity, grade, employment type). Who is in it is worked out each time, never stored. In use from release 7 |

Release 6 (migration `5_moving_in`, live 2026-12-25) adds four columns that may be empty:
- `Employee.knownFrom`: the day they were moved in. Before it, values read "Not known here".
- `Employee.imported`: what the last file said, encrypted, to tell "changed here" from "changed there".
- `ImportBatch.state`: the choices made so far. `ImportBatch.undo`: what it replaced, encrypted.

The uploaded file is encrypted, and deleted on confirm, on cancel, or after 7 days. Pay, bank and ID columns are never stored.

Release 7 (migration `6_everyone`, live 2026-12-25) adds the role `EMPLOYEE`: someone who signs in only for their own record. `Employee.userId` is their sign-in, whatever its role; `Employee.candidateId` is the candidate they were hired from. An `EMPLOYEE` account follows the record's name and work email.

`employees_as_of(date)` returns everyone with their values on that date, under the caller's rights.

### Offers (offer-and-join release 8, live 2026-12-27)
Migration `7_offers`. Every table has `companyId` and the lock.

| Table | Holds |
|---|---|
| `Offer` | Who it is for, the drive, the state, which version counts, the last day to answer. `revision` catches two people saving at once. A person has one live offer at most; the database enforces it |
| `OfferVersion` | The terms as offered, who prepared them, who approved them, and the answer: typed name, time, fingerprint of the letter. Once approved, neither the terms nor the answer can change |
| `OfferFile` | The letter and the signed copy, encrypted, each bound to its own row (ADR-008). Bytes can be cleared, never replaced |
| `LetterTemplate` | A name and the wording. Retired, never deleted |

Salary is not a column. What HR types for a letter is kept encrypted in `OfferVersion.letterInput` and printed in the letter, nowhere else.

An offer past its last day stays `SENT` in the table and reads as expired. Letters, signed copies and typed values are cleared 30 days after an offer ends, and the offer itself is deleted after 12 months. Accepted offers stay.

### Joining (offer-and-join release 9, live 2026-12-28)
Migration `8_joining`. Both tables have `companyId` and the lock. Whoever accepted earlier gets a joining from the migration; the hourly job makes any that are missing.

| Table | Holds |
|---|---|
| `Joining` | One per accepted offer: the joining date (HR may move it; the signed offer stays as it was), the documents asked for, the person's own details until they join, background check, hold, and the appointment letter with its signature. Once signed, the letter and signature cannot change |
| `JoiningTask` | A task for one joiner: who does it, days from the joining date, and when it was done |

`OfferFile` also holds documents (`DOCUMENT`, with what it was sent for and HR's review), and the appointment letter and its signed copy (`APPOINTMENT`, `APPOINTMENT_SIGNED`).

The lists every joiner starts from are in the company's settings (`joining.documents`, `joining.tasks`). Each joining keeps its own copy.

### Openings (openings release 10, live 2026-12-28)
Migration `9_openings`. The three tables have `companyId` and the lock.

| Table | Holds |
|---|---|
| `Opening` | One job, on a drive of its own (ADR-009): description, legal entity, location, department, type, places, last day, state (`DRAFT`, `OPEN`, `PAUSED`, `CLOSED`). The title and role are the drive's |
| `Application` | One application: contact details, source, the consent text as it was shown, who moved it into round 1 and its account, who turned it down and why, withdrawn, and the day it is deleted. Only the fingerprint of the status link is kept |
| `ApplicationFile` | The resume, sealed with `SETTINGS_KEY` and bound to its application |
| `Referral` | Release 11, migration `9a_referrals`: one employee's link to one job. The code is random and says nothing by itself. `Application.referredById` holds who referred them; the first one of a person stands, and a leaver's link names nobody |

The company's own `name` and `slug` (the short address of its jobs page) can now be changed in Settings. `Comment` may be about an application instead of a candidate.

An application has no account until HR moves it into round 1. `accountMade` says the account was made for it, so the clean-up may delete that account too. Applications are deleted 12 months after the job closes, unless the person joined or has an offer.

On Joined, in one step: the employee record is made or reopened, the details move to `EmployeePrivate` and are cleared here, and the offer becomes `JOINED` with its `employeeId`. The database refuses one without the other. If they did not come, details and documents are deleted 30 days later.

### Leave (time-and-exit release 12, live 2026-12-28)
Migration `9b_leave`. All eleven tables have `companyId` and the lock.

| Table | Holds |
|---|---|
| `WorkPattern`, `PatternFor` | Halves worked on each day of a one-to-six-week cycle that starts on a Monday; who has one of their own, from a date. Nobody set: Monday to Friday, in code |
| `Holiday`, `HolidayPick` | A location's holidays; who took which optional one |
| `LeavePolicy`, `LeaveType`, `LeaveRule` | Policies in order, the first that fits a person applies; one list of kinds for the company; what a policy says about a kind, from a date. No group means everyone except contractors; no start date means not switched on |
| `LeaveRequest`, `LeaveDay` | A request and its answer; each half day it uses. The database refuses one half day twice |
| `LeaveEntry` | Every change to a balance, in hundredths of a day (ADR-010). A balance is their sum. Never edited; removed only with the person or by undoing an import of opening balances |
| `LeaveFile` | A document for a request, sealed with `SETTINGS_KEY`, deleted a year after that leave year ends |

`ImportBatch` also holds imports of opening balances (`state.kind = "LEAVE"`), which the employee import never lists.

### Probation and exit (time-and-exit release 13)
Migration `9c_exit`. All four tables have `companyId` and the lock. The dates of leaving stay on `EmploymentPeriod`; an exit never repeats them.

| Table | Holds |
|---|---|
| `Probation` | One for each time someone works here: the date it ends on, the manager's view, HR's decision. A date never decides anything |
| `Exit` | How and why someone leaves, and who confirmed, cancelled, closed the sign-in and released the letters. One open exit for each time someone works here, by the database. "Left" is worked out from the last day |
| `ExitTask` | One exit's checklist. `days` count from the last day; letters wait for those marked `needed` |
| `EmployeeFile` | Letters for a confirmed or leaving employee, sealed with `SETTINGS_KEY`. The person sees one from `releasedAt` |

`LetterTemplate.purpose` says what a letter is for: `OFFER`, `CONFIRMATION` or `LEAVING`. Lengths of probation and notice, and the starting checklist, are company settings (`exit.terms`, `exit.tasks`).

### Attendance (time-and-exit release 14)
Migration `9d_attendance`. All eight tables have `companyId` and the lock.

| Table | Holds |
|---|---|
| `Shift` | A name, start and end in minutes of the day, break, grace. An end before the start is the next day |
| `AttendanceRule` | Which group marks, how (`APP`, `PLACE`, `FILE`), on which shift, between which dates, in what order |
| `Site` | A named place and how many metres around it count |
| `Mark` | One In or Out: when, when it arrived, how. `key` makes a mark sent twice count once. `way` is empty for a device that doesn't say. Never changed, by the database |
| `MarkPlace` | Where a mark was made. Deleted 90 days after the press, every day by `src/lib/retention-server.ts` |
| `DayFix` | Another reading of a day: times (`TIMES`), an amount set by HR (`COUNT`), or a day in lieu (`LIEU`), with who asked and who answered |
| `Sheet` | One closed month of one legal entity |
| `SheetDay` | One person's day in a sheet as it stood; `was` holds the earlier reading for a day of a month closed before. Neither can be changed or removed, by the database |

A day's state is worked out each time from marks, shift, leave, holidays and corrections (`src/lib/attendance/day.ts`). Only a sheet stores it. `ImportBatch` also holds device files (`state.kind = "MARKS"`). `LeaveRule.forWorking` marks the kind of leave that gives a day back for working on a day off.

### Company policies and letters (run-the-day release 16)
Migration `9f_policies`. All five tables have `companyId` and the lock. A company policy is a text people read and accept; `LeavePolicy` is something else.

| Table | Holds |
|---|---|
| `CompanyPolicy` | Name, group (none: everyone), retired. `past`: `[{groupId, retired, until}]`, whose it was before |
| `PolicyVersion` | Text, or a sealed PDF with the words read out of it; fingerprint, start date, must it be accepted, days, accept again, review date. One draft a policy. The database refuses any change once published |
| `PolicyAcceptance` | Person, version, time employed, day, fingerprint, signed in or on paper with a sealed scan. One for each three; never edited |
| `LetterRequest` | A letter someone asked for: template, who it is for, state, answer, the letter made for it. One waiting for each person and template |
| `LetterCount` | The last letter number given in a year |

New columns: `LetterTemplate.askable`; `EmployeeFile.number` (unique in the company) and `madeFrom` (fingerprint of the record it was filled in from); `PeopleGroup.past` `[{rules, until}]` and `OrgItem.past` `[{parentId, until}]`. A `past` entry held until its day, that day not included. Only due dates of policies read it; leave, patterns and attendance go by today's groups, as before.

### Desks and assets (run-the-day release 17)
Migration `9g_assets`. All five tables have `companyId` and the lock.

| Table | Holds |
|---|---|
| `Desk`, `DeskMember` | A named team that looks after things: location (whose holidays count), letters wait for its items or not; its people, one of them the lead |
| `AssetKind` | Desk, name (unique in the company), up to eight details to fill in |
| `Asset` | Kind, tag (unique in the company, however it is typed), details, location, the import it came from |
| `AssetEntry` | One step of an item: its number in the item's line (unique), step, state and holder after it, day, condition, note, by whom. Never edited, by the database; days only go forward |

An item's state is its last entry; nothing else stores it. Steps and where they lead: `src/lib/desks/line.ts`. Who has or had an item can't be deleted.

New columns: `JoiningTask.deskId`, `kindId`; `ExitTask.deskId`; both can have the owner `DESK`. What a leaver has to give back is read live, not stored as a task. `ImportBatch` also holds files of items (`state.kind = "ASSETS"`).

### Helpdesk (run-the-day release 18)
Migration `9h_helpdesk`. All four tables have `companyId` and the lock.

| Table | Holds |
|---|---|
| `HelpKind` | Desk, name (unique at the desk), working days to answer, who gets it first, always private or not, still offered or not |
| `HelpQuestion` | Who asked, kind, answerer, private or not, state, sealed subject, the day the clock started and its days, the last line the person has seen; once closed: the day, working days it took, late or not. The key of the form it came from, unique for each person |
| `HelpEntry` | One line: its number (unique in the question), step, sealed text, day, by whom; the desk a note belongs to, or where it was handed. Never edited, by the database; goes only with its question |
| `HelpFile` | A sealed file of a line, its name sealed too |

Organisation chart (hr-home release 20, migration `9i_org_chart`):

| Table or column | Holds |
|---|---|
| `EmployeePhoto` | One photo per employee, sealed with `SETTINGS_KEY`. Deleted when they have left |
| `OrgItem.headId` | Who heads a department. Only on a department, only someone of the same company. No history: shown for today only |

When an answer is due is stored nowhere: `src/lib/desks/clock.ts` works it out. The database refuses to delete a question that isn't closed. Who asked or answered one can't be deleted. The setting `helpdesk` holds who to contact about harassment and the months closed questions are kept.

### Rosters (time-and-exit release 15)
Migration `9e_rosters`. All three tables have `companyId` and the lock.

| Table | Holds |
|---|---|
| `RosterDay` | One person's planned day: off, half or whole, and the shift. A draft until `publishedAt`; then it replaces the work pattern's day. `changedAt` when it was changed after that |
| `Swap` | Two people changing a day with each other: `ASKED`, `AGREED` by the colleague, `APPROVED` or `DECLINED`, `CANCELLED` |
| `Overtime` | The answer about a day's minutes past the shift. No row: not answered, so it doesn't count |

`SheetDay.overtime` holds the approved minutes of a closed month.

## 3. Relationships Overview
Subject 1-n Question (no cascade; a subject is deactivated, not deleted). Assessment.subjectMix refers to subjects by id inside JSON (no foreign key). Assessment n-n User through AssessmentMember (team). User 1-1 CandidateProfile and 1-1 ResumeFile. User (candidate) 1-n Comment; User (author) 1-n Comment; Attempt 1-n Comment. Other relationships unchanged.

## 4. Data Lifecycle
Proctoring flags, snapshots and ID photos are deleted N days after a test ends when the Company Admin sets a retention period (daily, `src/lib/retention-server.ts`). The Company Admin can permanently delete an assessment (cascades to its attempts, assignments, team) or a candidate (cascades to attempts, profile, resume, comments; their EmailLog rows are deleted too).
Students are created or updated by upload, matched on login ID. Temporary passwords exist only in the sealed credentials token and in the emails and downloads built from it; the password hash is stored. Subject questions can be deactivated; subjects are deactivated, not deleted.

## 5. Sensitive Data
Plain passwords: never in the DB, logs, AuditLog or EmailLog (BR-004). SMTP and AI secrets: encrypted at rest, redacted in the UI. Student names and emails are personal data and are scoped per college. Resumes and profiles are personal data: resumes are served only through `GET /api/resume/[userId]` (never a public URL), and neither resume text nor comment text goes into AuditLog or server logs (people BR-006). Comments are never exported.

## 6. Change Rules
Schema changes only through `prisma/schema.prisma`, recorded here and, when significant, as an ADR. Changing `SETTINGS_KEY` later makes saved secrets unreadable (re-enter them).

### DSA + LLD (dsa-lld, 2026-12-07)
- `Assessment.kind` (`APTITUDE` default | `DSA_LLD`), `Assessment.dsaCount` (0–25, default 20): medium DSA questions on a 25-question DSA + LLD paper, LLD gets the rest (specs/features/dsa-lld-25). `Assessment.perSection` is no longer read (TECH_DEBT #10).
- `Question.dsaVariant` (1–3) and `Question.dsaSection` (`MEDIUM_DSA` | `HARD_DSA` | `LLD`); such questions have no category and no subject. Index `(dsaVariant, dsaSection, active)`.
- `CandidateVariant` (new): one row per candidate (`userId` unique, cascade delete), `variant` 1–3, `source` `HR` | `AUTO`, `setById`. Never updated.
- `AssessmentCandidate` (new): named candidates per assessment, unique `(assessmentId, userId)`, cascade on both.
- `Attempt.variant`: the variant the paper was drawn from (null for aptitude).
- Postgres sequence `dsa_variant_seq` (migration `1_dsa_sequence`) drives the round robin.
- Generated bank (dsa-lld-bank, 2026-12-07): no schema change. 3,000 more DSA/LLD questions, codes `DSAG-MED-`, `DSAG-HARD-`, `DSAG-LLD-` + 4 digits, `source = "GENERATED"`, inserted once by the seed (skipped when 3,000 `DSAG-` rows exist).

### Rate limits (concurrent-load, 2026-12-08)
- `RateLimit` (`key` text PK, `n` int, `resetAt` timestamptz, index on `resetAt`): one fixed window per key,
  counted in one `INSERT … ON CONFLICT … RETURNING n`, shared by every server process. Expired rows are
  deleted by the hourly background tick. Created by `db push`; no data migration.

### Job roles and resume links (hiring-drives Part 1, 2026-12-10)
- `JobRole { id, name unique, active, createdAt }`: roles students opt for (SDE, Data Analyst). Not the staff `Role` enum. Turned off, never deleted.
- `StudentJobRole { userId, roleId }`, primary key (userId, roleId), index on roleId; cascades with the user and the role.
- `Drive { id, title, roleId, status DRAFT|RUNNING|CLOSED, createdById, createdAt }`: a hiring drive for one job role. Only RUNNING drives open tests.
- `DriveCollege { driveId, collegeId }`, primary key both; cascades with the drive and the college.
- `DriveRound { id, driveId, order 1..n, title, kind TEST|INTERVIEW, assessmentId?, shareToken? unique }`; unique (driveId, order) and (driveId, assessmentId). The test is set null if it is deleted. A test in round 2+ has no college assignments (enforced in the actions).
- `RoundDecision { roundId, userId, decision SHORTLISTED|NOT_SHORTLISTED|PASS|FAIL, note, decidedById, decidedAt }`, primary key (roundId, userId), index on userId; cascades with the round and the user. Round 1 is open to students of the drive's colleges holding the role (or anyone with a decision in it); round n to those SHORTLISTED/PASS in round n-1.
- `CandidateProfile.resumeUrl String?`: an http/https link set by Company Admin or HR (upload sheet or student page).
- Applied by `db push` at container start; additive only.

## retest (2026-12-10)
- `Attempt.round Int @default(1)` and `Attempt.replacedAt DateTime?`. The unique key is now (assessmentId, candidateId, round), with an index on (assessmentId, replacedAt). The *current* attempt is the one with `replacedAt` null; replaced attempts are history only. `scripts/pre-push.sql` swaps the index before `db push`.
- `Retest { assessmentId, userId, openUntil, grantedById, updatedAt }`, unique (assessmentId, userId), index on userId; cascades with the test and the student. The student's own test window ends at the later of the test's end and `openUntil`.

## interview-scheduling (2026-12-12)
Additive (`db push`, ADR-001); design in specs/features/interview-scheduling/DESIGN.md, ADR-005.
- `CalendarConnection { userId PK, googleEmail, refreshTokenEnc, connectedAt, revokedAt? }`: one per staff user who connected Google Calendar. `refreshTokenEnc` is `seal(token, "google-refresh", { actorId: userId })`; never leaves the server. Cascades with the user.
- `InterviewBooking { id, roundId, studentId, interviewerId, startsAt, minutes, status BOOKED|CANCELLED|DONE, eventId?, meetUrl?, createdById, createdAt }`, unique (roundId, studentId): one row per student per interview round, reused on cancel and rebook. Index (interviewerId, startsAt) for clash checks. Cascades with the round and the student.
- `Scorecard { bookingId PK, ratings Json {criterion: 1-5}, recommendation HIRE|NO_HIRE|HOLD, notes ≤ 2,000, submittedAt, updatedAt }`: the interviewer's feedback; keeps the criteria it was scored on. Cascades with the booking.
- `DriveRound.criteria String[]` (default empty): the interview round's scorecard criteria, 1-8.
- Sensitive: refresh tokens (encrypted) and interview feedback (staff only; Organisation Admins never see it).

## Companies (hrms-foundation releases 2 and 3; ADR-007)
- `Company`: id, name, slug (unique), status, timeZone, createdAt. Ours has the fixed id `home`.
- `SupportAccess`: who asked to view a company's records, why, for how long, and who approved it. Unused until release 4.
- `companyId` on every other table except `RateLimit` and `PilotRequest`. A new row takes the connection's company; with none named it falls back to `home`, for release 2 only (removed in release 4).
- Migration `3_lock` turns on row-level security: the app's login `axiom_app` sees and writes only rows of the company its connection names (`app.company`), and none without one. `RateLimit` is shared; anyone may add a `PilotRequest`, only `home` reads them; `Company` is read-only to the app.
- Triggers `company_link_*` refuse a link to a record of another company, which a foreign key alone would accept.
- Unique per company, beside the old unique-everywhere keys (removed in release 4): User email and loginId, College code, Subject name, JobRole name, Question code, Setting key.
- A new table needs, in its own migration: a `companyId` with the same default, the `company` policy, a grant to `axiom_app` and a `company_link_*` trigger per link. Tests fail, and the app refuses to start, without the lock.

## hiring-plan (release 21, migration `9j_hiring_plan`; ADR-012)
- `PlanRound { id, roleId, order, title, kind, assessmentId?, criteria, mark?, minutes?, interviewerIds?, proof?, days?, moves? }`, unique (roleId, order): what a job role's openings start with. Copied into `DriveRound`, so a change reaches no opening that exists. Cascades with the role; a deleted test leaves the round without one.
- `DriveRound` gains the same settings, all empty for older rounds. `moves`: `PLAN` (people move on by themselves) or empty (HR decides). A test that moves people needs a `mark`, on the score HR sees; for reasoning tests that is the IQ number.
- `RoundDecision.rule Json?`: what the plan went by (`{score, mark}` or `{interview, lowest}`). Empty when a person decided. `decidedById = 'plan'` is the plan; no such user exists.
- `Drive.movesPausedAt`, `Application.movesPausedAt`: the plan waits for the whole job, or for one person.
- `Application.keepText`, `keepAt`: the words this person said yes to when asked whether their details may be kept for another job. Both or neither. It changes no deletion date.
- `Application.linkById`: who in HR made this person's private link. Such a link can never set a password.
- `InterviewProof { bookingId PK, type jpg, size, data }`: the picture that shows an interview took place, sealed as `interview-proof:<bookingId>` (ADR-008). Goes with the interview, and when the person withdraws.
- Index `AuditLog(entityId, createdAt)`, for each person's trail.

## hiring-plan (release 22, migration `9k_interview_times`)
- `InterviewHours { userId PK, hours [{day 1 Monday to 7, from, to in minutes, Indian time}], most, link? }`: when an interviewer takes interviews, how many a day at most, and their own meeting link. Someone without a row, or with no hours, is never picked by the plan.
- `BookingStatus` gains `HELD`: a time the plan proposed, waiting for both to say yes. Every reader treats it as not booked (`agreed()` in src/lib/interviews.ts).
- `InterviewBooking` gains `askedAt` (when the present time was put to both; empty when a person set it), `interviewerYesAt`, `studentYesAt`, `interviewerSince` and `studentSince` (since when each has been silent; a new time the same day doesn't start it afresh), `changes` (three, then HR), `tried` (interviewers who didn't answer) and `why`, of a cancelled one: `AGAIN` (the plan proposes anew), `SILENT`, `CHANGES`, `GONE`, `MISSED` (HR decides), or empty (a person cancelled it).
- Two exclusion constraints, `InterviewBooking_interviewer_time` and `InterviewBooking_student_time`: neither of the two has overlapping interviews, held ones included, whoever makes them (extension `btree_gist`). Done and cancelled ones take no time.
- Going back to release 21: run `release-held.sql` first, since release 21 doesn't know `HELD`.
- The app's connections run with `jit=off` (src/lib/db.ts).

## field-hiring (release 24, migration `9l_mandates`; ADR-013)
- `Mandate { id, number, openingId unique, kind FIELD|CALLING, cityId, lenderId, assigneeId?, openOn, targetOn, priority, holds [{from, to?}], cancelWhy?, importId? }`: what a lender asked for. It is an opening with more fields: its places, state, rounds and people are the opening's. `number` is unique in a company and reads as M-00042.
- `FieldItem { id, kind STATE|CITY|LENDER|AGENCY, name, parentId? (a city's state), retiredOn? }`: HR's lists. A name stands once in a list, however it is typed. What is used can only be taken off, not deleted.
- `FieldDetail { applicationId PK, stateId?, city?, birthDate?, education?, dra?, draNumber?, monthsAll?, monthsCollections?, lastOrg?, lastOrgType?, experience?, salary?, broughtById?, agencyId? }`: what field hiring asks about someone. `salary` is sealed as `field-salary:<applicationId>` (ADR-008).
- `FieldException { id, applicationId, rule, why, askedById, askedAt, answeredById?, answeredAt?, yes?, until?, answer? }`: one rule, for one person, until one day. The database refuses an answer by whoever asked, and a yes without a last day.
- `Role` gains `RECRUITER`. The database can't take it out again.
- A person's stage is never stored; `src/lib/field/stage.ts` works it out.
- `AuditLog` action `recruiter-password`: a recruiter was shown this account's password. Approving an offer and matching a later application both look for it.
- Going back to release 22: `before-release-22.sql` first (DEPLOYMENT section 6).

### Release 25, migration `9m_field_offers`
- `OfferPay { versionId PK, terms, apart, savedAt }`: the salary offered, in rupees a month, for one version of an offer. Two sealed parts (ADR-008): `terms` (base, variable, PF) as `offer-terms:<versionId>`, `apart` (TDS, the agency's fee in percent) as `offer-apart:<versionId>`. What makes a letter is given the first and has no way to the second. Once approved with it, the database refuses a change.
- `OfferVersion.employerId?`, `EmploymentPeriod.employerId?` (a `FieldItem` of kind AGENCY): on whose payroll. Empty means ours, as everyone was before. An approved version keeps its employer.
- `FirstVisit { offerId PK, mandateId, on, caseNumber, recordedById, recordedAt }`: the first visit or call. It is what fills a place in a mandate; elsewhere an accepted offer still does.
- `Replacement { id, mandateId, offerId? unique, byId, at }`: the place of someone who backed out, opened again. It stays counted when the offer is cleared away.
- Whether a mandate is filled, how many places are, and who backed out are worked out, never stored.
- Going back to release 24 needs no script first. It takes off-role people for ours; `off-role-people.sql` lists them.

### Release 26, migration `9n_papers`
- `FieldIdentity { applicationId PK, consentText, consentAt, pan?, panPrint?, aadhaar? }`: the row is the yes. `pan` is sealed (ADR-008) as `field-pan:<applicationId>`, `aadhaar` holds the last four digits, sealed as `field-aadhaar:<applicationId>`. `panPrint` is a keyed fingerprint, to find the same PAN on somebody else.
- `Paper { id, applicationId, askId, name, type, size, sha256, data?, issuedOn?, expiresOn?, state, why?, addedById, addedAt, answeredById?, answeredAt? }`: `state` is `WAITING`, `ACCEPTED` or `AGAIN`. For each paper at most one accepted and one other. `data` is sealed as `paper:<id>`, and empty only on one asked for again. Hangs on `FieldIdentity` and goes with it.
- `Pack { id, forWhom, picked, files, parts, byId, at }`: what went out, by IDs and fingerprints. The database refuses a change.

### Release 36, migration `9t_employee_profile`
- `EmployeeProfile { employeeId PK, profile, fromId?, version, updatedAt }`: what an employee tells about themselves, in the shape of the application form (ADR-018), with up to five links. `fromId` names the application it was copied from.
- `EmployeeIdentity { employeeId PK, consentText, consentAt, onPaperById?, pan?, panPrint?, aadhaar? }`: the row is the yes (ADR-019). `onPaperById` is who in HR says they agreed on paper. `pan` is sealed (ADR-008) as `employee-pan:<employeeId>`; `aadhaar` holds the last four digits, sealed as `employee-aadhaar:<employeeId>`. `panPrint` is made like the one in `FieldIdentity`, so the same PAN is found in either.
- `EmployeePaper { id, employeeId, askId, name, type, size, sha256, data?, issuedOn?, expiresOn?, state, why?, addedById, addedAt, answeredById?, answeredAt? }`: as `Paper`, and sealed as `employee-paper:<id>`. Goes with the identity.
- `EmployeePrivate.more`: the further details a company switched on, sealed as `employee-more:<employeeId>`.
- The company's words, months, list and further details are the setting `people.papers`.
- All three tables are under the company lock. They and `more` go the set number of months after the last day; while no months are set, nothing goes. When somebody takes their yes back, HR deletes the identity and its papers at once.

### Release 35, migration `9s_apply_form`
- `Opening` says more about a job, each or none: `takes` (`FRESHER`, `EXPERIENCED`, empty for both), `yearsFrom`, `yearsTo`, `workMode` (`OFFICE`, `HYBRID`, `REMOTE`), `skills[]`, `education`, `payShown` (as HR typed it, for everyone to see).
- `Application` and `Prospect` have what somebody told about themselves (ADR-018): `kind`, `profile` (one JSON document: headline, skills, jobs, education and so on; its shape is `Profile` in `src/lib/candidates/form.ts`), `answers` (each with its question's words as they were read) and `expectedPay`, sealed (ADR-008) for that one row.
- `Prospect.statusHash`: the fingerprint of the private link of somebody who left a profile themself. The link is kept nowhere.
- `FormField { id, openingId?, key, rule, words?, hint?, kind?, choices[], asks?, place, retiredAt? }`: what the form asks. A ready-made field that differs from how it starts, or the company's own question. With `openingId`, for that job only. Under the company lock.

### Release 34, migration `9r_prospects`
- `Application` and `Prospect` have five facts, each of which may be empty: `years` (0 to 60, one decimal), `company`, `title`, `city`, `noticeDays` (0 to 365). `title` is the column `jobTitle` in the database: a job has a `title` too, and raw SQL joins the two.
- `Prospect { id, name, email?, phone?, link?, note?, source, consentText, consentAt, deleteOn, addedById }`: somebody with experience and no job yet (ADR-017). An email or a phone is enough. Gone on `deleteOn`, 12 months after they agreed, or once they go into a job.
- `ProspectFile`: their resume, sealed (ADR-008) and gone with them.
- Both are under the company lock.

### Release 33, migration `9q_roles`
- `User.role` also `STAFF`: an account whose role the company made. It is on no list in the code, so it opens nothing by itself.
- `StaffRole { id, name, levels, ticks, revision }`: `levels` is `{ MODULE: "SEE" | "MANAGE" }`; a module that isn't there is shut. Names are unique in a company, capitals aside.
- `StaffAccess { userId PK, roleId, allOrganisations, organisationIds, allOpenings, allMandates }`: the role of one account and whose records it reaches. Employees: `EmployeeAccess`, as for HR.
- `OpeningPerson { openingId, userId }`: who an opening is given to.
- All three are under the company lock. A role somebody has can't be removed.

### Release 31, migration `9p_story`
- `EmploymentChange.promotion`: HR calls this change a promotion. Only on a grade or a designation; the one column of the history that may change later.
- `EmployeeFile.added`, `datedOn`, `promotedOn`: added by HR from elsewhere, the day on it, and the promotion a letter is about. Only an added one may be a JPG or PNG; it has no number. The same file once for a person.
- `EmployeeFile.purpose` also `PROMOTION`, and for added ones `OFFER`, `APPOINTMENT`, `OTHER`. `LetterTemplate.purpose` also `PROMOTION`.
- The timeline and what is missing are worked out, never stored.
- The setting `field.on` is no longer read.

### Release 30, migration `9o_agent`
- `AgentAsk { id, kind, ref, userId?, since, times, askedOn?, why?, endedOn?, end? }`: one open thing asked of one person, and how often. One open row for each thing and person. `why` says why it waits for the accountable person instead.
- `AgentMessage { id, toId, senderId, firstSenderId, askIds, writtenOn, since, state, byId?, at? }`: one message to send; never its text. One waiting message from a sender to a person. `senderId` differs from `firstSenderId` once nobody sent it in time.
- `WorkReminder { userId PK, number?, consentText?, consentAt?, off }`: a person's own number for work messages, only with the words they agreed to, and "no reminders".
- All three are under the company lock, and go with the account. Messages and ended asks are deleted after 90 days, a number when its person leaves.
- Settings: `agent` (on, since, kinds, the two people, the day of the lawyer's yes) and `agent.ran`.
- `Mandate.verification`: whether this lender wants a police verification.
- `Setting` key `field.papers` = `{ on, since, text, months, list }`: the switch, the words, how long, and which papers from whom.
- Who is missing what, what has expired and who may get no new cases are worked out, never stored.
- Going back to release 25 needs no script. It doesn't delete papers on their day.
