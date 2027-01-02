# API_CONTRACTS.md

## Conventions
Same origin, cookie session (httpOnly JWT), JSON errors as `{ "error": string }`. Mutating API calls are same-origin checked. Most admin operations are Next.js server actions in `src/app/console/actions.ts`, not HTTP endpoints. Routes below are new or changed by assessment-operations; the attempt, export and ping routes are as before except where noted. Unauthenticated calls to admin-only routes get 401 from the middleware or 404 from the handler.

## Endpoints
### POST /api/auth/login (changed)
- Auth: none
- Request: `{ identifier: string (1-200), password: string (1-200) }`. The identifier is an email (contains `@`, lower-cased) or a login ID (upper-cased, spaces removed). Replaces the old `{ email, password }` body.
- Response: 200 with the session cookie and home path; 400 bad body; 401 uniform "wrong credentials"; 429 too many attempts (20 per IP and 8 per account per minute).
- Implemented in: src/app/api/auth/login/route.ts, src/lib/identifier.ts

### POST /api/credentials/download (new)
- Auth: Company Admin, Organisation Admin (others 404)
- Request: JSON `{ token }`, the sealed credentials token from an import or reset. POST only so the token never appears in a URL.
- Response: 200 .xlsx `student-credentials.xlsx` (Name, Roll number, Login ID, Email, Temporary password); `no-store`.
- Errors: 410 token expired or invalid, or every student already changed their password; 413 body over 3 MB; 429 more than 5 downloads of one token; 404 wrong role.
- Implemented in: src/app/api/credentials/download/route.ts, src/lib/credentials.ts

### GET /api/templates/[kind] (new)
- Auth: `students.xlsx` Company Admin, HR and Organisation Admin; `questions.xlsx` Company Admin and HR (see People below)
- Response: 200 .xlsx template with headers and one example row; 404 for an unknown kind or the wrong role.
- `students.xlsx` columns (group-results): `name, roll number, email, department, batch`. The `college code` column is gone; the college is chosen on the upload screen.
- Implemented in: src/app/api/templates/[kind]/route.ts

### GET /api/export/assessment/[id] (changed)
- Adds subject columns and the combined score, and ranks by the FR-031a rule (IQ-only tests rank as before; an Organisation Admin's Rank is within their college).
- Query (group-results, all optional): `college` (college id), `batch`, `dept` (branch). Empty or missing = All; `__none__` = Not set (null or ""). Batch and branch match without case. Rank and Cohort percentile are computed within the filtered group. An Organisation Admin's `college` is ignored (their own college is forced). Unknown values give 200 with a header-only file; a repeated param uses its first value. The file name adds the non-All parts: `<title>-<CODE>-<batch>-<branch>-results.csv`.
- Implemented in: src/app/api/export/assessment/[id]/route.ts, src/lib/groups.ts (`parseGroupFilter`, `candidateWhere`, `groupFileName`)

### Server actions (new, not HTTP routes)
Student upload and reset, credentials send and retry, test email, college contact, subject save, subject question upload, AI draft and save for subjects, AI and SMTP settings and connection tests, assessment save with `subjectMix` and `iqWeight`. All re-check role and college scope on the server. See `src/app/console/actions.ts`.

#### Group targeting changes (group-results, 2026-12-04)
- `saveAssessment` (Company Admin, HR, Organisation Admin) adds form fields:
  - `colleges` (repeated college ids; ignored for an Organisation Admin, whose own college is used), `branches`, `batches` (repeated; none = All). Rows are re-derived on the server as college × branch × batch from each college's options (record ∪ its students' values); a college that lacks a chosen value gets no row for it.
  - `groupsChanged=1`: on edit, assignments are rewritten only when this is set (create always writes them). Assessment and assignment writes are one transaction. An Organisation Admin only replaces their own college's rows.
  - `confirmRemoval=on`: needed when the new groups drop students who have not attempted yet.
  - Errors: "Choose at least one college." (none, unknown or inactive id); "<values> isn't a branch or batch of any chosen college."; "None of the chosen colleges has those branches and batches."; "This removes 1 student who hasn't attempted yet. Tick 'Remove them' to save." / "This removes <n> students who haven't attempted yet. Tick 'Remove them' to save."
- `saveCollege`: now allowed for Company Admin and HR (was Company Admin only); Organisation Admins are refused. Returns `{ ok, message, data }` where `data` is the saved college (`{ id, name, code, departments, batches }`) so the "+ Add college" pickers can select it. `toggleCollege` (deactivate/activate) stays Company Admin only.
- `addAssignment`: removed. Assignments come from `saveAssessment`'s "Who takes this"; `removeAssignment` stays.
- `importStudents`: new field `collegeId` (required for Company Admin and HR, must be an active college, else "Choose an organisation."; ignored for an Organisation Admin, whose own college is used). The sheet has no college column. Branch and batch values are trimmed, capped at 60 characters and stored in the spelling the college already uses (record or existing students, ignoring case). Result `data` adds `newBranches` and `newBatches` (values added to the college's lists).

### POST /api/attempts/[id]/event (changed by proctoring gates)
- Auth: the candidate who owns the attempt (`ownAttempt`); 401 not signed in, 404 not theirs, 409 `{ error, status }` once the attempt has ended.
- Body: `{ type, message?, snapshot? }`. `type` must be a key of `EVENT_RULES` other than `IDENTITY` and `RESUMED`; it now also accepts `NOISE_SUSTAINED` and `FACE_DETECTION_UNAVAILABLE`. 400 "Invalid event" otherwise.
- Throttle: 40 events per attempt per minute, over which the route returns `{ ok: true, throttled: true }` and drops the event. `TAB_HIDDEN` skips the throttle so a tab switch is never dropped.
- Response (recorded event): `{ ignored: false, terminated: false, violations, integrity, tabSwitches, warning }`. For `TAB_HIDDEN`, `tabSwitches` is the attempt's `TAB_HIDDEN` count (1 or 2) and `warning` is the server-decided warning number (1 or 2) the client shows; for other types `tabSwitches` is absent and `warning` is null.
- The third recorded `TAB_HIDDEN` (or reaching the assessment's `maxViolations`) returns `{ ignored: false, terminated: true }` and ends the attempt as `TERMINATED`.
- De-bounced (same LOW/MEDIUM type within 10 s): `{ ignored: true, terminated: false }`, no row written, no tab warning shown.
- Once per attempt: a `FACE_DETECTION_UNAVAILABLE` for an attempt that already has one (for example after a page reload) returns `{ ignored: true, terminated: false }` and writes nothing.
- Implemented in: src/app/api/attempts/[id]/event/route.ts, src/lib/engine/attempt.ts (`logEvent`), src/lib/engine/config.ts (`EVENT_RULES`, `tabSwitchOutcome`)

## People feature (phase 2)
Role changes to the routes above: HR has the Company Admin's phase 1 access everywhere except settings and staff users; HR edits colleges but cannot deactivate them (group-results). `POST /api/credentials/download` and `students.xlsx` allow Company Admin, HR and Organisation Admin; `questions.xlsx` Company Admin and HR. `GET /api/export/assessment/[id]` allows Company Admin, HR and Organisation Admin; every other role (including Interviewer and Viewer) gets 404 (was 403 before Task 10). Exports never contain comments, profiles or resumes.

### POST /api/me/resume (new)
- Auth: Candidate only (others 404).
- Request: `multipart/form-data` with one `file` field. `Content-Length` is required (411 without it); bodies over 5 MB + 64 KB are refused before reading.
- Checks: file 1 byte to 5 MB; type sniffed from content (`%PDF-` or a DOCX zip with `word/document.xml`, max 1,000 entries); the file name and client MIME are ignored. 5 uploads per 10 minutes per user (429).
- Response 200: `{ resume: { name, kind, size, uploadedAt }, suggestions?: Profile, note?: string }`, `no-store`. The file is stored (replacing any earlier one) before any extraction. With AI off `note` is "AI suggestions are off; fill in your profile below."; unreadable text or an AI failure gives a note, never an error. Suggestions are never saved by this route.
- Errors: 400 "Upload a PDF or Word (.docx) file." / "The file is too large. The limit is 5 MB."; 411; 429.
- Implemented in: src/app/api/me/resume/route.ts, src/lib/resume.ts, src/lib/resume-extract.ts (worker), src/lib/ai.ts

### GET /api/resume/[userId] (new)
- Auth: the owner, Company Admin, HR, and Interviewers or Viewers on a team assessment the candidate is assigned to or has an attempt on (the "full" candidate view). Everyone else, including Organisation Admins and users who must change their password, gets 404. No resume is also 404.
- Response 200: the file with `content-type` from the stored kind, `content-disposition: attachment` (name re-sanitised), `cache-control: no-store`, `x-content-type-options: nosniff`, `content-security-policy: sandbox; default-src 'none'`. Audited as `resume.download` (ids only).
- Implemented in: src/app/api/resume/[userId]/route.ts, src/lib/access-server.ts (`loadCandidateView`)

### Server actions (new)
All re-check role (and team or college scope) on the server and write an audit entry with ids only.
- `src/app/console/people-actions.ts`:
  - Company Admin: `setUserActive`; adding and changing users is in `role-actions.ts` (see Roles and users). Guards (`staffChangeAllowed`): no self-demote or self-deactivate, the last active Company Admin cannot be demoted or deactivated, candidates are not managed here, staff roles have no college, Organisation Admins need an active college.
  - Company Admin and HR: `addTeamMember` / `addTeamMemberForm` (target must be an active Interviewer or Viewer), `removeTeamMember`.
  - Company Admin, HR, Interviewer, Viewer with the "full" view of the candidate: `addComment` (1-2,000 chars, optional `attemptId` that must belong to the candidate and, for team roles, to a team assessment; 30 per minute per user), `editComment` (author only, within 15 minutes), `deleteComment` (author within 15 minutes, or Company Admin and HR any time; soft delete).
- `src/app/me/profile/actions.ts`: `saveProfile` (Candidate; validated with `ProfileInput`).
- Errors use `{ error }`; an unknown or out-of-scope candidate or comment returns "not found", never a reason.

## Interview scheduling (2026-12-12)
Off unless `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `GOOGLE_REDIRECT_URI` are set (pages then read "Google Calendar is not set up on this server."). Calendar roles: Company Admin, HR, Interviewer.

### GET /api/google/oauth/start (new)
- Auth: a calendar role that need not change its password; otherwise 303 to `/login`. Google not set up: 303 to `/account/calendar?error=1`.
- Response: 303 to Google's consent screen (offline access, scopes `openid email calendar.events calendar.freebusy`). `state` is sealed with SETTINGS_KEY, bound to the user, valid 10 minutes.

### GET /api/google/oauth/callback (new)
- Opens `state` (wrong user, expired or tampered → error), exchanges `code`, stores the refresh token sealed in `CalendarConnection`, audits `calendar.connect` (ids and Google email only).
- Response: 303 to `/account/calendar?connected=1`, or `?error=1` on any failure. Tokens never reach the browser.

### Server actions (new): src/app/console/interview-actions.ts
All re-check role on the server, return `{ error }` or `{ ok, message }`, and audit with ids only (never notes or tokens).
- Company Admin and HR: `setRoundCriteria(roundId, criteria[])` (1-8 items, 1-60 chars, unique ignoring case; interview rounds only); `bookInterview({ roundId, studentId, interviewerId, date, time, minutes })` (student must be admitted to the round; interviewer active, calendar role, connected; IST time in the future; 30/45/60/90 minutes; refused on an app clash or a Google busy time; creates the Google event with a Meet link first, deletes it if the save fails); `rescheduleInterview({ bookingId, … })` (BOOKED and no scorecard yet; moves or recreates the event); `cancelInterview(bookingId)` (deletes the event; still cancels when the calendar is disconnected).
- The assigned interviewer (or Company Admin / HR): `submitScorecard({ bookingId, ratings, recommendation, notes })` (one 1-5 rating per round criterion, HIRE / NO_HIRE / HOLD, notes up to 2,000 chars; locked once HR decides the round; marks the booking DONE).
- Any calendar role: `disconnectCalendar()` (revokes at Google, deletes the stored token).
- Errors use plain sentences, e.g. "This student already has an interview in this round. Reschedule it instead.", "Couldn't reach Google Calendar. The interview was not moved. Try again."

## Employees (hrms-foundation release 5, live 2026-12-25)
Server actions in `src/app/console/employee-actions.ts`. All need Company Admin or HR with employee access. A person outside your access answers "Employee not found", the same as one who never existed. Changes to a record send the `version` they started from; if it moved, nothing is saved and the message says so.

| Action | Does |
|---|---|
| `createEmployee`, `saveEmployeeDetails` | Add a person; fix name, work email or joining date |
| `changeEmployee`, `correctEntry`, `undoEntry` | Change values from a date (`promotion` if HR calls it one); correct an entry; undo one that has not started |
| `setPromotion` | Calls the grade and designation changes of a day a promotion, or no longer |
| `removeDocument` (exit-actions) | Takes an added document off, with a reason; never a letter made in Axiom and released |
| `saveLeaving`, `rehireEmployee`, `moveTeam` | Notice and last day; a new period; a new manager for several people, all or none |
| `showPrivate`, `savePrivateDetails` | Logged, then shown; saved |
| `saveStructureItem`, `retireStructureItem` | The structure lists. Once leave goes by departments, only someone who looks after everyone can move one |

## Moving in (hrms-foundation release 6, live 2026-12-25)
Server actions in `src/app/console/import-actions.ts`. All need Company Admin, or HR who may see everyone. An import of another company answers as if it never existed.

| Action | Does |
|---|---|
| `uploadPeople` | Reads an Excel or CSV file (5 MB, 5,000 rows), people or past job changes; stores it encrypted |
| `matchPeople`, `matchWords` | Which column is which; what the file's words mean here. Remembered for next time |
| `confirmPeople` | Saves all of it or none. Refused if anything changed since the preview |
| `undoPeople`, `cancelPeople`, `checkPeople` | Put back; throw away; mark the check sheet as checked |

- `GET /api/export/employees`: Company Admin only, 404 for anyone else. One workbook the importer reads back. Logged before it is sent.
- `GET /api/templates/employees.xlsx`: the empty template.
- All spreadsheet uploads now refuse files with more than 100,000 merged cells, ignore drop-down rules, and read at most 1,000 characters a cell.

## Everyone (hrms-foundation release 7, live 2026-12-25)
In `src/app/console/employee-actions.ts`, for whoever manages the record (never their own):

| Action | Does |
|---|---|
| `giveSignIn`, `giveManySignIns` | A sign-in or a new password; up to 100 at once, answered with an Excel file of one-time passwords. Linking a Company Admin's account needs a Company Admin |
| `endSignIn` | Stops an employee's sign-in; a staff or candidate account is only unlinked |
| `saveHiredFrom`, `clearHiredFrom` | Which candidate they were hired from |
| `previewGroup`, `savePeopleGroup`, `removePeopleGroup` | Groups, within the HR user's own access |

In `src/app/my/actions.ts`, for anyone with an employee record. The record comes from the session, never from the request:

| Action | Does |
|---|---|
| `showMine`, `saveMine` | Their own private details; saves the five contact fields only |

- Giving an `EMPLOYEE` account a staff role (Users page) sets a new one-time password.
- A person whose last day has passed is refused at sign-in and on their next click, whatever their role.

## Offers (offer-and-join release 8, live 2026-12-27)
For Company Admin, and HR within the legal entities and locations they look after. Anyone else gets 404. Each save names the `revision` it started from; an older one is refused.

In `src/app/console/offer-actions.ts`:

| Action | Does |
|---|---|
| `submitOffer`, `approveOffer`, `sendOfferBack` | The approval. Whoever prepared or changed the version cannot approve it |
| `extendOffer`, `withdrawOffer` | A later last day; an end, with a reason |
| `addOutside` | A candidate sign-in for someone hired outside a drive, or their existing one |
| `saveLetterTemplate`, `retireLetterTemplate` | Letter templates: Company Admin, or HR who see all employees |

In `src/app/me/offer/actions.ts`, for the signed-in candidate: `acceptOffer` (offer, version, typed name, password, optional drawing) and `declineOffer` (reason, note).

- `POST /api/offers`: saves a draft, with a template or an uploaded PDF up to 5 MB. Returns `{ id }` or `{ error }`.
- `POST /api/offers/[id]/paper`: records an acceptance on paper, with the signed copy (PDF, JPG or PNG up to 5 MB) and a reason.
- `GET /api/offer-files/[id]`: a letter or signed copy, always as a download, never cached, logged before it is sent.

## Joining (offer-and-join release 9, live 2026-12-28)
HR's actions follow the same rules as offers, in `src/app/console/offer-actions.ts`:

| Action | Does |
|---|---|
| `moveJoining`, `saveCheck`, `holdJoining`, `liftHold` | Joining date with a reason, background check, hold |
| `acceptDocument`, `askAgain` | Reviews a document. The reason is shown to the person |
| `saveJoiningTask`, `removeJoiningTask` | Tasks of one joiner |
| `recordJoined`, `recordNoShow` | Makes or reopens the employee record; or closes the offer |
| `saveJoiningDocument`, `saveSetupTask`, `removeFromSetup` | The lists everyone starts from: Company Admin, or HR who see all employees |

In `src/app/my/joining-actions.ts`: `saveMyDetails`, `removeMyDocument` and `signMyAppointment` for the joiner; `tickJoiningTask` for whoever the task belongs to, and HR.

- `POST /api/me/documents`: the joiner sends a document: `ask` (what it is for), `file` (PDF, JPG or PNG up to 5 MB) and `replaces` for one HR sent back. At most 15 files.
- `POST /api/offers/[id]/appointment`: gives an appointment letter, from a template or a PDF; with `signed`, records one signed on paper.
- `GET /api/offer-files/[id]` serves these files too: to HR who manage the person, and to the person. Never to managers.

## Openings (openings release 10, live 2026-12-28)
- `POST /api/apply/[slug]/[id]`: **public, no sign-in.** Form fields `name`, `email`, `phone`, `file` (PDF or .docx up to 5 MB), `consent`, and optionally `link`, `note`, `from`. Returns `{ link }`, the status page, or `{ error }`. A known email gives the same answer as a new one. Limits: 20 an hour per address and 300 per company, 20 fields, 5 resume checks at once (503, try again). A sender from another site gets 403; the middleware leaves this route out so that a large file isn't copied first.
- `GET /api/application-files/[id]`: one resume, always as a download, logged first. HR, the interviewer booked with that person for that job, and the team of a test of that job the person took.
- `GET /api/export/applicants/[id]`: HR's list as a spreadsheet, with the page's filters, logged first.

Actions in `src/app/console/opening-actions.ts`, for Company Admin and HR:

| Action | Does |
|---|---|
| `keepOpening`, `moveOpening` | Create or edit; open, pause, close, reopen |
| `saveReferrer` | Adds, changes or removes who referred an applicant, with a reason; logged (release 11) |
| `addApplicantEmail`, `giveStatusLink` | The email of someone added without one; a new status link, which ends the old one |
| `decideApplicants`, `answerEveryone` | Turn down, undo, delete; after closing, turn down everyone still waiting |
| `markSame` | Two applications are one person's, or not |
| `moveApplicants` | Into round 1, making accounts where needed. Returns the one-time passwords once |

In `src/app/console/interview-actions.ts`, an interview can be set by hand, with no Google and no email.

Interviews that arrange themselves (hiring-plan, release 22). An answer is `{ say: "yes" | "none" | "other", startsAt, asked, to? }`: `startsAt` and `asked` as the page showed them, `to` one of the offered times. If either has changed, nothing is saved and the answer says what it is now.
- Interviewer, HR, Company Admin, each for themselves: `saveInterviewHours({ hours, most, link })`, `otherTimes(bookingId)`, `answerInterview(bookingId, answer)`; `interviewMissed(bookingId)` for the interview's own interviewer, or HR, once it has begun.
- Candidate, signed in: `myOtherTimes(id)`, `answerMyInterview(id, answer)` (`src/app/me/actions.ts`), 60 a minute for each person.
- Public, with the applicant's own link: `timesByLink(slug, code, id)`, `answerByLink(slug, code, id, answer)` (`src/app/c/actions.ts`), 60 a minute for each address, for that job alone and only where the account was made for that application.

Mandates (field-hiring, release 24): `src/app/console/mandate-actions.ts`. Company Admin and HR: make, change, assign, hold and cancel a mandate, the lists and settings, the import, answers to exceptions, the last salary. Recruiters as well, in their own mandates: save, pass or turn down a person, and ask for an exception. Saving a person answers with one of: saved and what is still needed, moved in with the one-time password (once), or whose phone it is (HR alone).

Offers and the end (field-hiring, release 25). For HR and Company Admins whose scope covers the place, and never about themselves or someone they referred: `keepVisit(form)`, `dropVisit(id)`, `replacePerson(id)` in `src/app/console/mandate-actions.ts`; `savePayment(form)` and `showPay(offerId, versionId)` in `src/app/console/offer-actions.ts`. `showPay` writes who opened it first, then answers with the salary; it is the only way to read one. A recruiter has none of these; `/console/mandates/figures` and `/console/mandates/backed-out` show them their own mandates, without what HR wrote.

Papers and packs (field-hiring, release 26). Everything answers 404 while papers are switched off, except that people can take their own yes back.
- `POST /api/papers`: `id` (the application), `ask`, `file` (PDF up to 5 MB, or JPEG up to 2 MB; an Aadhaar as JPEG only), and with it `pan`, `last4`, `draNumber`, `issuedOn`, `expiresOn` where that paper needs them. The person, HR for the place, or the recruiter of the mandate, after the yes. A refusal says why in `error`.
- `GET /api/papers/[id]`: one paper, logged first. The person and HR for the place; anyone else gets 404, the recruiter who added it too.
- `GET /api/packs/[id]?part=n`: one ZIP of a pack, logged first, for its maker only. Refused once a paper in it has changed, gone or expired.
- `src/app/my/paper-actions.ts`: `agreeToPapers`, `takeBackPapers`, only the person. `src/app/console/mandate-actions.ts`: `acceptPaper`, `askPaperAgain`, `paperNotCovered`, `keepNumbers`, showing the numbers, making a pack; the switch and the words are Company Admin's.
- `GET /api/reminders/[id]/open`: for the message's sender only. Looks again at what is open, then 303 to WhatsApp with the text and, where allowed, the number; otherwise back to To send. Never cached, no referrer. 401 signed out.
- `src/app/agent-actions.ts`: `sayWhat` (sent, told, away, wrong) for the sender; `switchAgent`, `switchAgentKind`, `giveMessageBack`, `askOnceMore` for who answers for the agent; `saveAnswerers`, `saveAgentWords` for Company Admin; `saveMyNumber`, `removeMyNumber`, `saveMyReminders` for the person.

## Leave (time-and-exit release 12, live 2026-12-28)
- `POST /api/leave-files`: `ask` (the request) and `file` (PDF, JPG or PNG up to 5 MB). The person themselves, or HR who manage them.
- `GET /api/leave-files/[id]`: one document, always as a download, logged first. The person and HR in scope; anyone else, the manager too, gets 404.
- `GET /api/export/leave?what=leave|waiting|balances|entries&from=&to=`: a spreadsheet of the people HR may see, logged. Balances go at most two years ahead (400 beyond). Entries has a State column: carried days not confirmed yet read "To be confirmed".

In `src/app/my/leave-actions.ts`, for anyone with an employee record: `planMyLeave` (what the days cost, before asking), `askForLeave`, `takeHoliday`, `cancelLeaveRequest`; for whoever is above the person, or HR in scope: `answerLeave`, `answerLeaveCancel`.

In `src/app/console/leave-actions.ts`:

| Action | Does |
|---|---|
| `planLeaveFor`, `recordLeave`, `changeBalance`, `giveOwnPattern`, `confirmYearEnd` | For one person or a year end: HR within the people they may see, never for themselves |
| `saveWorkPattern`, `dropPattern`, `saveHolidayDay`, `dropHoliday`, `copyHolidayYear`, `saveLeaveType`, `saveLeavePolicy`, `addStartingPolicy`, `copyLeavePolicy`, `dropPolicy`, `switchLeavePolicy`, `endLeavePolicy`, `saveLeaveRule`, `moveInOrder` | Setup: only those who see everyone |
| `uploadBalances`, `matchBalances`, `confirmBalances`, `cancelBalances`, `undoBalances` | Opening balances from a file: only those who see everyone |

## Probation and exit (time-and-exit release 13)
- `POST /api/employee-files`: `employeeId`, `purpose` (`CONFIRMATION`, `LEAVING`, `GENERAL`, or `PROMOTION` with `promotedOn`) and a template or a PDF. Or a document from before Axiom (release 31): `what` (`OFFER`, `APPOINTMENT`, `CONFIRMATION`, `PROMOTION`, `OTHER` with `name`), `day`, `seen`, and a PDF, JPG or PNG up to 5 MB. HR in scope, never for themselves.
- `GET /api/employee-files/[id]`: one letter, always as a download, logged first. HR in scope; the person once it is released and while the exit stands. Anyone else gets 404.
- `GET /api/export/exits?from=&to=`: a spreadsheet of joiners, leavers and every exit among the people HR may see, logged.

In `src/app/my/exit-actions.ts`, for anyone with an employee record: `sendResignation` (needs their password), `withdrawResignation` (until HR confirms); for whoever is above the person: `sendView` (what they suggest about a probation); for the owner of a task: `tickLeavingTask`.

In `src/app/console/exit-actions.ts`:

| Action | Does |
|---|---|
| `decideProbation`, `startProbation` | Confirm, extend or end; set a date for someone who has none. HR within the people they may see, never themselves |
| `startExit`, `confirmLastDay`, `changeExitKind`, `cancelLeaving` | The exit itself. `confirmLastDay` also changes the dates later |
| `keepExitTask`, `dropExitTask` | One exit's checklist |
| `closeSignIn` | Closes the leaver's sign-in at once; an account that only shares their work email is closed by a button of its own, by a Company Admin |
| `releaseLeaving`, `releaseLetter`, `removeLetter` | Letters: all of an exit's, one confirmation letter, take back a draft |
| `saveProbationStart`, `saveExitTerm`, `dropExitTerm`, `saveExitAskTask`, `dropExitAskTask` | Lengths, notice and the checklist everyone starts with: only those who see everyone |

`saveLeaving` in `employee-actions.ts` is gone: a last day is confirmed on the exit.

## Attendance (time-and-exit release 14)

- `POST /api/attendance/mark`: `{ marks: [{ who, key, way: "IN" | "OUT", waitedSince: ISO | null, place: { lat, lng, accuracy } | null }] }`, up to 50. For the signed-in employee only: one with another `who` is refused. Answers `{ results: [{ key, ok, error? }] }`; a mark sent twice is `ok` twice and kept once. `waitedSince` is the phone's time for a mark that waited; without it the server's clock counts. 401 without a session.
- `GET /api/export/attendance?entity=&month=YYYY-MM`: a closed month as a spreadsheet, logged. HR who sees the whole entity; anyone else gets 404.

In `src/app/my/attendance-actions.ts`: `askCorrection`, `askDayBack`, `cancelCorrection` for oneself; `answerCorrections` for whoever is above the person, and HR in scope.

In `src/app/console/attendance-actions.ts`:

| Action | What it does |
|---|---|
| `settle` | HR in scope says how days count, with a reason. Never their own |
| `closeAttendance` | Closes a month of a legal entity, for good |
| `saveAttendanceRule`, `endAttendanceRule`, `moveAttendanceRule`, `dropAttendanceRule` | Who marks, how, from when, in what order. These and the ones below: only those who see everyone |
| `saveWorkShift`, `dropShift`, `saveWorkSite`, `dropSite` | Shifts and work sites |
| `uploadMarks`, `matchMarks`, `confirmMarks`, `cancelMarks` | A device's file: upload, match its columns, see what it adds, save |

Rosters (release 15), all in `src/app/my/attendance-actions.ts`:

| Action | Does |
|---|---|
| `fillRoster`, `saveRoster`, `publishRoster` | A team's week. The manager, those above them, HR in scope. A change says what the page saw, so nobody overwrites another's |
| `askToSwap`, `agreeToSwap`, `dropSwap` | The two people themselves |
| `answerSwapped` | Whoever may answer for both; never for a swap of one's own |
| `answerExtra` | Approves or turns down hours past the shift. The minutes must be those of the day now |

`next.config.mjs` allows geolocation on `/my/attendance` and `/attendance-offline.html` only.

Company policies and letters (release 16):

| Action or route | Does |
|---|---|
| `POST /api/policy-files` | A policy's draft, written or as a PDF (who looks after everyone), or a copy signed on paper (`what=paper`, HR in scope). 200 uploads in 10 minutes |
| `GET /api/policy-files/[id]` | A policy's PDF, or a signed copy. The person, and HR in scope. Logged |
| `GET /api/export/policies?policy=` | Two sheets: where everyone stands today, and every acceptance there ever was. HR in scope. Logged |
| `publishPolicy`, `savePolicyDetails`, `throwAwayDraft`, `setPolicyRetired` (`console/policy-actions.ts`) | Only who looks after everyone. Publishing says which draft the page showed; a changed one is refused |
| `checkLetters`, `makeLetters`, `releaseSeveral`, `turnDownAsk` (`console/letter-actions.ts`) | Letters to several people, up to 200, 25 at a time; saying no to a request. HR in scope, never for themself |
| `acceptPolicy`, `askForLetter`, `takeBackAsk` (`my/document-actions.ts`) | The person's own. Accepting takes their password and the version they had open |

Desks and assets (release 17):

| Action or route | Does |
|---|---|
| `answerItem`, `reportItem` (`my/desk-actions.ts`) | The holder's own: I have it, I don't, damaged, lost. Says which entry the page showed; a later one is refused |
| `moveItem`, `keepItem` (`my/desk-actions.ts`) | The item's desk, Company Admin, HR for everyone: each step of an item; adding and correcting one. Never to or for themself. To anyone else the item doesn't exist |
| `keepDesk`, `dropDesk`, `addMember`, `makeLead`, `dropMember`, `keepKind`, `dropKind` (`console/asset-actions.ts`) | Desks, their people and kinds. Only who looks after everyone |
| `uploadAssets`, `matchAssetColumns`, `bringInAssets`, `cancelAssetImport`, `undoAssetImport` (`console/asset-actions.ts`) | Items from a file: upload, match, save what the preview showed, undo while nothing has moved. Only who looks after everyone |
| `GET /api/export/assets` | Items now and every entry. A desk's own, or all for who looks after everyone. Logged |

Helpdesk (release 18):

| Action or route | Does |
|---|---|
| `POST /api/questions` | A form with up to five files (PDF, JPG, PNG, 5 MB each). Without `id`: a new question (`kindId`, `subject`, `text`, `private`, `formKey`; the same key twice is one question). With `id`: something said on it (`text`, `seq`, `note`, `then` = `WAIT` or `CLOSE`). `seq` is how many lines the page showed; 409 when there are more by now. Answers `{ id }`. 60 in ten minutes |
| `GET /api/question-files/[id]` | One file, always as a download. Who may read its line. Logged |
| `GET /api/export/questions` | Ordinary questions as facts, without words. Only who looks after everyone. Logged |
| `handQuestion`, `policiesOn` (`my/help-actions.ts`) | Hand a question to someone on its desk or to another kind; the person's policies that match a subject |
| `keepHelpKind`, `dropHelpKind` (`console/asset-actions.ts`) | Kinds of question. Only who looks after everyone |
| `saveHelp` (`console/actions.ts`) | Who to contact about harassment, and how long closed questions are kept. Company Admin |

HR home (release 19):

| Action or route | Does |
|---|---|
| `GET /api/export/home?entity=&location=&department=&job=&source=&createdBy=` | A spreadsheet of what waits, the figures and the funnel, as the reader sees them on the dashboard. Private questions only as a number. Company Admin and HR. Logged |
| `saveLimits` (`console/actions.ts`) | After how many working days each kind of thing is late, 0 to 60. Company Admin. Logged |

Organisation chart (release 20):

| Action or route | Does |
|---|---|
| `GET /api/export/chart?on=` | A spreadsheet of the people and managers on the reader's chart. `on` counts for HR only; not a date is 400; more than 10 a minute is 429. Logged |
| `POST /api/photos` | The signed-in employee's own photo: a JPEG, cleaned and sealed |
| `GET /api/photos/[id]` | The photo of an employee, for those who may see them on the chart; otherwise 404 |
| `giveNewManager` (`console/employee-actions.ts`) | Several people, one manager, from a date, with a reason. All or none. HR for each of them, never for themself |

## Search (release 37)

| Call | What |
|---|---|
| `POST /api/search` `{ q }` | 2 to 80 letters. `{ kinds: [{ title, items: [{ href, label, note? }], all?, failed? }] }`: at most five of a kind, `all` is the address of the full list, `failed` says that kind couldn't be read. Only what the person may open. 400 for too few or too many letters, 401 signed out, 429 after 120 in a minute. Never kept |

## An employee's profile and papers (release 36)
| Call | Does |
|---|---|
| `POST /api/employee-papers` | One paper: `id` (whose), `ask`, `file` (PDF or JPEG by content; Aadhaar JPEG only), and `pan`, `last4`, `issuedOn`, `expiresOn` where that paper has them. By the person, or by HR who may change their record and has Personal papers. Only after they agreed. 60 in 10 minutes for each user |
| `GET /api/employee-papers/[id]` | The same people; logged first. Anyone else gets 404 |
| `POST /api/photos?of=<employeeId>` | HR sets the photo of somebody they look after. Without `of`, one's own, as before |
| `my/profile-actions.ts` | Agree, agreed on paper, accept, ask again, not covered, take off, delete all when they take their yes back, correct and show the two numbers, save About (names the version it started from), fill About from the application. Each checks who asks, by itself |
| `console/paper-setup-actions.ts` | The switch, the words and months, each paper, the further details. Company Admin alone |

## Applying and leaving a profile (release 35)
Public, no sign-in:
- `POST /api/apply/[slug]/[id]` also takes `form`, one JSON text: `{ kind, city, skills, education, answers, ... }`, checked field by field against that job's form (`checkForm` in `src/lib/candidates/form.ts`). What is wrong comes back as `{ error, fields }`, one message for each field. Without `form` it is the short form of before.
- `POST /api/apply/[slug]`: the same for somebody who leaves a profile for no job in particular. Returns `{ link }`, their private page. 10 an hour per address, 200 per company. Refused while the company takes no profiles.
- `/c/[slug]/jobs` takes `q`, `place`, `sort` and the filters in the address, so a search can be shared.

For whoever manages that job, or every job for the company's form: `keepForm` (`console/opening-actions.ts`) saves what the form asks. Changed by someone else meanwhile: nothing is saved.
`GET /api/export/applicants/[id]` has a column for each fact, section and question somebody answered. Expected salary is a column only for who may read it, and the log says so.

## Candidates with experience (release 34)
Actions in `src/app/console/candidate-actions.ts`, for whoever manages Openings. With a job: whoever manages that job. With none: whoever manages every job.

| Action | Does |
|---|---|
| `addCandidate` | One person, into a job or with none yet. `data.told` when they may be here already; the same form with `anyway` saves it. 120 in 10 minutes for each user. Replaces `addApplicant` |
| `changeWaiting`, `deleteWaiting` | Somebody with no job yet |
| `putWaitingInJob` | Makes them an applicant of that job with everything they have, and removes the waiting record, both or neither |
| `uploadCandidates`, `saveUpload`, `cancelUpload` | A file of up to 500: read and checked, then saved. Saving is refused when anything changed since the check. 10 uploads in 10 minutes for each user |

- `addStudent` (`actions.ts`): one student from a form, through the same code as a file with one row. 60 in 10 minutes.
- `GET /api/prospect-files/[id]`: the resume of somebody with no job yet, always as a download, logged first. Otherwise 404.
- `GET /api/templates/experienced.xlsx`: the sheet for the upload.

## Roles and users (release 33)
Actions in `src/app/console/role-actions.ts`; the rules are in `src/lib/roles`. The first three are a Company Admin's alone, and never about themself.

| Action | Does |
|---|---|
| `saveMadeRole` | Makes or changes a role: `id?`, `revision`, `name`, one field per module (`SEE`, `MANAGE` or empty), `tick[]`. A module brings See of what it needs. Changed by someone else meanwhile: nothing is saved |
| `removeMadeRole` | Removes a role nobody has |
| `saveStaffUser` | Adds or changes a user: `id?`, `name`, `email`, `role` (`HR` and so on, or `made:<id>`), and the reach. A new one's password is in `data.password`, once. An employee's email gives their account the role and a new password |
| `saveOpeningPeople` | Who an opening is given to: `id`, `person[]`. For whoever manages every opening |

Every page, route and action names its module: `requireAccess(module, level, ...roles)`, `apiAccess`. `tests/fixtures/module-access.json` lists which module opens which place, and `role-access.json` what each fixed role opens; a place missing there fails the test. What is shut or out of reach answers 404, or "not found".

HR's and a Company Admin's alone, whatever a made role holds: `giveSignIn`, `giveManySignIns`, `endSignIn`, `recordLeave`, `planLeaveFor`, `settle`, and answering offers, leave, corrections and resignations. A made role that names itself or its own team as somebody's manager is refused.

## Events / Webhooks / Jobs
The hourly job in `src/lib/retention-server.ts` also deletes questions closed longer ago than the company keeps them. It also starts probations for those who have joined, writes leave that has become due, recounts leave ahead and deletes old leave documents. Email is sent in process from the action (no queue); see TECH_DEBT.

## Change Rules
Breaking changes need a version bump or migration path and an ADR. The login body change is breaking for any external caller using `{ email }`.
