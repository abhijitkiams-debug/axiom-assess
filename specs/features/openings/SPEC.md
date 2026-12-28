# FEATURE SPECIFICATION (two shippable parts)

Status: Approved
<!-- Approved by the owner on 2026-12-28, with the defaults in section 15. -->

Parent: [docs/HRMS_PRD.md](../../../docs/HRMS_PRD.md), Release 1, Plan, source and assess (FR-011, FR-012, FR-020, FR-021, part of FR-014). Named as the next spec in [offer-and-join](../offer-and-join/SPEC.md), section 4. Builds on [hiring-drives](../hiring-drives/SPEC.md) and offer-and-join.

## 1. Feature Name
Openings: from a job anyone can apply for, to Selected.

## 2. Problem
Axiom hires only from colleges. A drive takes students of chosen colleges who hold a job role. Someone with five years' experience has no way in, except HR adding them by hand at the offer, after the hiring happened somewhere else. So for most jobs there are no applications, no reasons for rejection and no test on the record.

**Part A** opens the door: a job page, applications, and the rounds that exist today. **Part B** adds referrals and the numbers. Part A is useful alone and goes live first.

Part A completes the finish line of PRD Release 1: a person goes from application to active employee with nothing retyped.

## 3. User Stories
- As HR, I want to publish a job and share its address, so that anyone can apply.
- As an applicant, I want to apply from my phone in a few minutes, and see later where I stand.
- As HR, I want every applicant for a job in one list, so that I can read, choose and move on.
- As HR, I want chosen applicants to take our test and interviews, so that everyone is judged the same way.
- As HR, I want to record why someone was turned down.
- As an employee, I want to refer someone and see whether it led anywhere.
- As a leader, I want to know where good people come from and how long hiring takes.

## 4. Scope

### In scope
**Part A: Openings and applications (release 10)**
- Openings: draft, open, paused, closed.
- A public jobs page for the company, and a page for each job.
- An application form with a resume, consent and a private status page.
- HR adds an applicant by hand, for people found elsewhere.
- Reading applications: move forward or turn down with a reason, one or many at a time.
- The same rounds, tests, leaderboard and offers as drives.
- Interviews and scorecards that work without Google Calendar.
- Deleting applicants' data on a date they were told.

**Part B: Referrals and numbers (release 11)**
- Each employee's own link for an opening, and what came of it.
- Applicants, conversion, source and time to hire for each opening.

### Out of scope
- **Seat and budget approval** (FR-010). A budget is salary data, and that arrives with payroll. An opening holds the number of places only.
- **Posting to Naukri, LinkedIn or Indeed.** HR pastes the job's address there. The source is recorded.
- **Emails, WhatsApp and calendar invites.** On hold by the owner. The status page and a message for HR to copy do the job.
- **AI that scores, ranks or rejects applicants** (FR-093). Nobody is turned down by software.
- **Talent pool search** (FR-013). It needs separate consent and is worth little until there are past applicants.
- **Agencies** (FR-015), in Release 4 of the PRD.
- **Merging two people into one.** Possible duplicates are shown; HR decides.
- Custom questions per job, custom domains, page designs.
- Changes to who enters campus drives. They work as they do today.

## 5. Decisions

**From the owner**
- Openings, a careers page, applications and referrals are the next part (offer-and-join spec, approved 2026-12-26).
- Email and calendar work is on hold (2026-12-24). Nothing here depends on sending anything.

**Approved with this spec (owner, 2026-12-28)**

| # | Decision | Why |
|---|---|---|
| D1 | An opening runs on the rounds that exist. People enter it by applying, instead of by college and role. | Tests, scorecards, leaderboard and offers work from day one. No second hiring engine to keep in step. |
| D2 | Applying does **not** create an account. HR moving someone forward does. | A public form that makes accounts invites junk, and lets anyone claim someone else's email. |
| D3 | After applying, the person gets a private status link to save. | They know where they stand without email. The link shows the job and the stage, never their details. |
| D4 | The applicant sees four stages: Received, In progress, Offer, Not going ahead. | Honest and simple. Reasons and scores stay inside. |
| D5 | HR sees openings as they see drives today. College Admins see none. | One rule already in use. Offers keep their own, stricter access. |
| D6 | An unsuccessful application is deleted 12 months after the opening closes. The form says so. | BR-007 in the PRD. The applicant consents to exactly this. |
| D7 | A referral is a link the employee shares. The person applies themselves. | They give their own consent and details. Nobody uploads a friend's resume without asking. |
| D8 | Salary is not asked for, and has no field. | Same line as offers: no pay data until payroll. HR may write a range in the job's text. |
| D9 | HR can set an interview (interviewer, date, time, own meeting link) without Google Calendar. | Today a scorecard can only be written for an interview booked through Google, and that is on hold. Without this, applicants would have a Pass or Fail and no scorecard behind it. |

**Alternatives rejected**
- *An account at the moment of applying.* Easier to track, but unproven emails would sit beside real candidates' accounts.
- *A separate pipeline with its own stages.* More flexible, but two sets of rules for tests, results and offers.
- *A made-up college called "Direct".* Almost no work, but it would bend every college count and ranking.

## 6. Functional Requirements

### Part A: Openings and applications
- **FR-A1** HR creates an opening: title, job role, description, legal entity, location, department, employment type, number of places, last day to apply (optional). Choices come from Structure. Title, role, description and location are needed to open it.
- **FR-A2** States: draft, open, paused, closed. Paused and closed jobs take no applications; people already in continue. A closed opening can be opened again.
- **FR-A3** Rounds are set up as in a drive: tests and interviews, in order. An opening can take applications before its rounds exist.
- **FR-A4** The company's jobs page lists open jobs with title, location, department and type, with search. Each job has its own page and address, and shows well when shared.
- **FR-A5** The form asks for: name, email, phone, resume (PDF or Word, up to 5 MB), a link (optional) and a short note (optional). Consent is a box the person ticks, beside plain words on use and deletion date.
- **FR-A6** After applying they see "We have your application", with the private status link and a button to copy it.
- **FR-A7** The status page shows the job, the date and the stage (D4). From it a person can withdraw, which asks once more first. Their application and resume are then deleted within a day. If they were already in the rounds, HR sees "withdrew" and their test results follow the rules that exist today.
- **FR-A8** Applying again to the same job with the same email replaces nothing and reveals nothing: the person sees the same page as anyone. HR sees both on one line and picks.
- **FR-A9** HR can add an applicant by hand: name, email or phone, resume (optional), source, and a tick that the person agreed.
- **FR-A10** The opening shows its applicants: name, date, source, stage, possible duplicate. Filters by stage and source, search by name, email or phone, and an export.
- **FR-A11** An applicant's page shows the resume, details, note, other applications, and staff comments. Every resume opened is logged.
- **FR-A12** HR moves one or many applicants into round 1. Each gets a candidate account, or an existing one HR confirms is theirs. Name, phone and resume come across, and the resume stays encrypted. HR gets each sign-in and a message to copy.
- **FR-A13** HR turns down one or many with a reason from a short list, plus an optional internal note. Reasons: skills, experience, location, notice period, place filled, no reply, other. This can be undone until the opening closes.
- **FR-A14** A person in the rounds is shortlisted, passed or failed exactly as in a drive, with the same leaderboard. A reason is asked for when they stop.
- **FR-A15** A Selected person gets **Make offer**, filled in from the opening: title, entity, location, department and type.
- **FR-A16** The opening shows places filled out of places open. When the last person joins, it suggests closing; it never closes itself.
- **FR-A17** On closing, HR sees who has had no answer and can turn them all down as "place filled".
- **FR-A18** A person's candidate page and employee record show the opening they came through, next to tests and interviews.
- **FR-A19** For an interview round, in an opening or a drive, HR can set the interviewer, date, time and an optional meeting link without Google Calendar. The interviewer sees it under My interviews and fills the same scorecard. Booking through Google stays as it is.

### Part B: Referrals and numbers
- **FR-B1** Employees with a sign-in see open jobs under **Refer someone**, and copy their own link for each.
- **FR-B2** The job page opened from that link says who referred them. The person can remove the referral before applying.
- **FR-B3** The employee sees each person they referred who applied: name and stage (D4). Nothing else. The form tells the applicant this.
- **FR-B4** HR sees the referrer on the applicant and can add or correct it, with a reason.
- **FR-B5** Each opening shows: applied, moved forward, passed each round, offered, accepted, joined; the same by source; and days from opening to acceptance. Every number opens its list.
- **FR-B6** Rejection reasons are counted for each opening.

## 7. Business Rules
- **BR-1** Nobody enters a round without HR moving them there.
- **BR-2** The public form never says whether an email is already known.
- **BR-3** An existing account is joined to an application only when HR confirms it, by exact email or login ID. Never by a partial or pattern match.
- **BR-4** One application counts once per opening and person, whichever source came first. The first referral stands.
- **BR-5** An employee cannot refer themselves. HR who referred someone can't decide on that person.
- **BR-6** Tests stay closed to an applicant until they are in that round, by page and by direct request.
- **BR-7** Unsuccessful or unanswered applications go 12 months after closing, with resumes. An account made only for that application goes with it, and so do its test results. Anyone with an offer, another live application, a campus drive or an employee record is kept.
- **BR-8** An opening left idle for 12 months is treated as closed for BR-7 on that day, so nothing is kept by neglect. HR is shown a warning 30 days before.
- **BR-9** Turning someone down, deleting, exporting and opening a resume are logged with who, whose and when.
- **BR-10** Interviewers see an applicant only when booked to interview them or on that test's team.

## 8. User Journeys
1. **Open a job.** HR creates "Accounts Executive, Pune", 2 places → adds an aptitude test and an interview → **Open** → copies the address into LinkedIn and Naukri.
2. **Apply.** Meera opens it on her phone → reads → adds her details and resume → ticks consent → **Apply** → saves the status link.
3. **Choose.** HR sees 40 applicants → reads → selects 12 → **Move to round 1** → sends each their sign-in. Turns down 20 as "experience".
4. **Assess.** Meera takes the test. HR sets her interview with Arun, who fills in a scorecard. She passes and becomes Selected.
5. **Offer.** **Make offer** → the offer is filled in → from here it is offer-and-join, unchanged.
6. **Refer.** Dev copies his link and sends it to a friend. She applies. Dev sees "In progress".

## 9. Edge Cases
- The job closes while someone is filling in the form: they are told, and nothing is saved.
- Apply pressed twice, or a connection lost while uploading: one application, never two.
- The resume is not what its name says, is damaged, or can't be read: refused with a plain reason, and the rest of the form stays filled in.
- The status link is lost: there is no lookup page, because it would reveal who applied. HR can make a new link, and the old one stops working.
- The email belongs to a student of a college, to a member of staff, or to an employee: HR is told which, and picks. A staff account is never used.
- The person already works here: HR sees "current employee".
- Two people share a phone number, such as a family: shown as a possible duplicate, never merged.
- A person is in a campus drive and an opening at the same time: both continue. The one-live-offer rule still applies.
- The test's window has ended when someone is moved into its round: HR is warned before moving them.
- Applicants without a college: results, percentiles and lists show a blank, never "Unknown college".
- Hundreds of junk applications: limits per address and per job. HR can select and delete them.
- A department or location is retired while the job is open: the job stays up, and HR is told.
- Someone withdraws in the middle of a test: the test is not cut short, and nothing is decided on it.

## 10. Data Requirements
Shape only; DESIGN.md settles the detail. All additive, in one migration per part.
- **Part A:** the opening's own details and state, linked to rounds; Application (opening, person's details, source, consent wording and time, stage, reason, status link kept only as a fingerprint, account once there is one); the resume, encrypted as in ADR-008; interview bookings that hold a meeting link typed by HR.
- **Part B:** the referrer on an application, and the employee's link.
- Every table carries its company, the lock and link checks, like all others.
- Resumes students upload today are not encrypted in the database. This spec does not change those.

## 11. API Requirements
Server actions in the console. Outside sign-in: the jobs page, a job, applying and the status page. Applying is the first public page that accepts a file, so it gets its own limits and security review. Resumes open only through a route that checks access and logs first. Outside someone's access: "not found".

## 12. Acceptance Criteria

### Part A
- **AC-A1** From application to employee record, no name, email, phone, title or place is typed again. *(PRD Release 1's finish line)*
- **AC-A2** A draft, paused or closed job accepts no application, including from a form opened earlier.
- **AC-A3** Applying with a known email and an unknown one gives the same page, words and status.
- **AC-A4** Applying creates no account. Moving forward creates exactly one, also when pressed twice.
- **AC-A5** An applicant cannot open a round's test before they are moved into it.
- **AC-A6** An email with `_` or `%` in it matches only itself.
- **AC-A7** The status page shows nothing but job, date and stage. A wrong or replaced link shows "not found".
- **AC-A8** An applicant's resume is not readable in the database, before or after they move forward. Every open by staff writes one log entry; if it cannot be written, nothing is shown.
- **AC-A9** Files that are disguised, damaged or oversized are refused, and the server keeps serving.
- **AC-A10** On the deletion date, the application, resume and any account made only for it are gone. Everyone BR-7 keeps is untouched.
- **AC-A11** For each role, a test confirms what can be seen and done, on pages, counts, search and downloads.
- **AC-A12** All existing tests pass, and every campus drive shows the same people, ranks and counts as before.
- **AC-A13** With Google not set up, an interviewer can be given an interview and submit its scorecard, and the leaderboard and employee record show it.

### Part B
- **AC-B1** An employee sees only the name and stage of people they referred, and nothing about anyone else.
- **AC-B2** Nobody can refer themselves, or decide on someone they referred, by page or by direct request.
- **AC-B3** Every number on an opening equals the length of the list it opens.

### Both
- **AC-1** Every new page, action and download is in the two-company test. None returns or changes the other company's data.
- **AC-2** Every page works at 375 px wide and by keyboard alone, with loading, empty, error and success states.

## 13. Non-Functional Requirements
- **Speed:** the jobs page opens in under 2 seconds on 4G. An opening with 1,000 applicants opens in under 2 seconds. The test room is no slower while applications arrive; the load test runs again before Part A goes live.
- **Security:** a review before each part goes live, recorded in docs/SECURITY_REVIEW.md.
- **Privacy:** only what FR-A5 lists. No date of birth, gender, photo, marital status or current salary.
- **Accessibility:** WCAG 2.2 AA.
- **Packages:** none new expected.

## 14. Dependencies and Risks

| Risk | Answer |
|---|---|
| A public upload form is a new way in for attackers | Type read from the file itself, size cap, limits per address and job, resume parsed apart from the server as today, security review before release |
| Wrong person matched to an application | Exact match only (BR-3). The open bug [ilike-wildcard-match](../../bugs/ilike-wildcard-match/BUG.md) covers the older lookups; fix it before Part A goes live |
| Applicants' data may need consent under the data protection law, whose main duties start 13 May 2027 (PRD, section 8) | Consent, its wording and the deletion date are kept from the first application. **Your lawyer should read the wording** |
| Without email, people don't hear back | Status link for them; a ready message for HR |
| Resumes grow the database | 1,000 applications at 1 MB is about 1 GB. The live disk is 5 GB with 0.6 GB used (2026-12-28). Measured in design, with a warning before it fills |
| Changing who may enter a round could disturb live campus drives | AC-A12, checked on a copy of live data before release |

## 15. Open Questions
Each has a default, so none blocks design.
1. **Does someone have to approve a job before it opens?** Default: no. HR opens it, and it is logged.
2. **May we keep unsuccessful applicants for 12 months?** Default: yes (D6), told on the form.
3. **Should the jobs page be linked from Axiom's own home page?** Default: no. That page sells Axiom. You link to your jobs page from your company website.
4. **Do you pay for referrals?** Default: Axiom shows who referred whom and when they joined. Paying waits for payroll.

## 16. Definition of Done
Every acceptance criterion verified and recorded in TESTS.md. Security and code review recorded in REVIEW.md. Part A live before Part B goes live. Each release needs the owner's OK.
