# Glossary

Business terms and their exact meaning in this product. Use these words in
specs, code names and UI text.

| Term | Meaning | In code as |
|---|---|---|
| Company Admin | (Called Super Admin until 2026-12; the code still says `SUPER_ADMIN`.) Runs their company: settings (base URL, SMTP, AI), staff users and deactivating colleges, plus everything HR can do. | `Role.SUPER_ADMIN`, `isSuperAdmin` |
| HR | Runs day-to-day hiring: students, colleges (create and edit, not deactivate), subjects, questions, assessments, assignments, results, exports, analytics, proctoring review, and assessment teams. No platform settings or staff users. | `Role.HR`; with Super Admin: `HIRING_ROLES`, `isHiringAdmin` |
| Organisation | A place whose students take tests and drives here, usually a college. Not our own company: that is "Company", and "Organisation chart" is its chart. The code, database and addresses say `college`. | `College` |
| Branch | A student's branch of study (CSE, ECE, …). Shown as "Branch" in the UI; stored as `department`. | `User.department`, `College.departments`, `AssessmentAssignment.department` |
| Batch | A student's passing-out year or cohort label (2026, …). | `User.batch`, `College.batches` |
| Group | Organisation × branch × batch. An assessment is assigned to groups; Results, export and Analytics filter by them. Empty branch or batch means All; branch and batch compare without case. | `GroupRow`, `expandGroups`, `GroupFilter`, `candidateWhere` (src/lib/groups.ts) |
| Interviewer | Staff user who sees, read-only, only the assessments they are on the team of, those results, and the profiles of those assessments' candidates; reads and adds comments. In phase 2 it differs from Viewer only in its label. | `Role.INTERVIEWER`; with Viewer: `TEAM_ROLES`, `isTeamRole` |
| Viewer | Same access as Interviewer in phase 2 (for example a hiring manager). | `Role.VIEWER` |
| Organisation Admin | The person at an organisation who looks after its students, such as a college's placement cell. Sees only their own organisation's students and results; sees candidate profile fields but not resumes or comments. | `Role.COLLEGE_ADMIN`, `collegeScope` |
| Staff user | Any HR, Interviewer, Viewer or Organisation Admin account managed by the Company Admin on the Users page. Staff roles other than Organisation Admin have no college. | `STAFF_ROLES` (people-actions.ts) |
| Assessment team | The Interviewers and Viewers added to one assessment by HR. Membership is what gives a team role access to that assessment and its candidates. | `AssessmentMember`, `isTeamMember`, `teamAssessmentIds` |
| Held time | An interview time the hiring plan proposed and keeps free until interviewer and candidate have both said yes. Not booked: no scorecard, resume or meeting link yet. | `BookingStatus.HELD` |
| Interviewer's hours | When someone takes interviews each week, and how many a day at most. Without them the plan never picks them. | `InterviewHours` |
| Candidate profile | A candidate's phone, links, education, experience, skills and summary. | `CandidateProfile`, `ProfileInput` |
| Resume | The one PDF or DOCX file a candidate uploads (5 MB max); a new upload replaces it. | `ResumeFile` |
| AI suggestions | Profile values the AI extracts from the resume; shown to the candidate to confirm, never saved on their own. | `suggestProfile` |
| Comment | An internal staff note on a candidate, optionally tagged to one attempt. Never shown to candidates or Organisation Admins. | `Comment` |
| Candidate view | What a user may see of a candidate: `self`, `full` (profile, resume, comments), `fields` (profile only, Organisation Admin) or none (404). | `CandidateView`, `candidateView`, `loadCandidateView` |
| Employee | A person who works, worked or will work here. One record for life; a rehire reopens it. | `Employee`, `EmploymentPeriod` |
| Change | A value of a record from a date, such as a new grade from 1 April. | `EmploymentChange`, `changeValues` |
| Correction | A fix to a change that was recorded wrongly. The wrong one stays in the history. | `correctChange` |
| As of | What was true, or will be, on a date. | `employees_as_of` |
| Structure | The lists records are built from: legal entities, locations, departments, grades, designations, cost centres. | `OrgItem` |
| Sign-in | The account a person uses. HR gives, links or stops it; an employee may have none. | `Employee.userId`, role `EMPLOYEE` |
| Group | People picked by rule, such as a department and a location. Follows them when they move. | `PeopleGroup` |
| Employee access | Which employees an HR user may see. None until Company Admin gives it. | `EmployeeAccess` |
| Offer | The terms offered to one person, and their answer. One live offer per person. | `Offer` |
| Offer version | The terms as they stood when approved. New terms make a new version, approved and signed again. | `OfferVersion` |
| Approver | The second person who checks an offer. Never someone who prepared or changed it. | `OfferVersion.approvedById` |
| Letter template | Wording used for many offers. Terms fill themselves in; HR types the rest, such as salary. | `LetterTemplate` |
| Signed copy | The approved letter, unchanged, plus a page with the name, time and fingerprint. | `OfferFile`, kind `SIGNED` |
| Fingerprint | A SHA-256 of the letter. If one byte changes, it no longer matches. | `OfferVersion.letterSha` |
| Joining | Everything between an accepted offer and the signed appointment letter. | `Joining` |
| Hold | HR's stop on a joining. Nobody can record the person as joined until it is lifted. | `Joining.hold` |
| Joined | HR says the person came. Only this makes the employee record. | `joined`, offer state `JOINED` |
| Appointment letter | The letter a new employee signs after joining. | `OfferFile`, kind `APPOINTMENT` |
| Opening | A job people can apply to. It runs on a drive of its own. Staff see "Job". | `Opening` |
| Applicant | Someone who applied and has no account yet. A candidate once HR moves them into round 1. | `Application` |
| Person with no job yet | Someone with experience whom HR added before there was a job for them. Goes into a job later, or is deleted after 12 months. | `Prospect` |
| Profile | What somebody told about themselves on the public form: headline, skills, jobs, education and so on. HR reads it on the candidate's page. | `Application.profile`, `Prospect.profile` |
| About | What an employee tells about themselves, for HR and them alone: headline, skills, earlier jobs, education, links. Copied from their application when they join. | `EmployeeProfile` |
| Employee papers | PAN, Aadhaar (covered, last four digits) and what else a company asks of every employee, after they agree. Apart from mandate papers. Off until a Company Admin switches them on. | `EmployeeIdentity`, `EmployeePaper` |
| Further private details | Gender, marital status and the like. Each one off until a Company Admin ticks it; nobody has to fill one in. | `EmployeePrivate.more` |
| Fresher, Experienced | The two kinds of person the form asks. Each is asked what fits. | `kind` |
| Question | Something a company adds to its form, for every job or for one. Retired, it is asked no more; earlier answers stay. | `FormField` |
| Expected salary | What a person hopes to earn in a year. Off until HR asks for it; read by HR and by roles with the salary tick. | `expectedPay` |
| Notice period | The days someone must still work where they are now. 0 means they can join at once. | `noticeDays` |
| Status link | The private address where an applicant sees job, date and stage, and can withdraw. | `Application.statusHash` |
| Turn down | HR stops an applicant, with a reason only HR sees. Can be undone. | `Application.stoppedAt`, `reason` |
| Referral | An applicant who came through an employee's own link, or whom HR marked as referred. The first one stands. | `Referral`, `Application.referredById` |
| Places | How many people a job is for. One is filled when someone joins. | `Opening.places` |
| Work pattern | Which days someone works, whole or half, in a cycle of one to six weeks. | `WorkPattern` |
| Leave policy | What leave a group of people gets. The first in the list that fits someone is theirs. | `LeavePolicy`, `LeaveRule` |
| Kind of leave | Earned, casual, sick and so on. A private kind shows managers only "Away". | `LeaveType` |
| Entry | One change to a balance: earned, given, taken, carried. A balance is the sum of its entries. | `LeaveEntry` |
| Recount | Working out leave ahead again after a holiday, pattern or place changes. Days no longer needed go back. | `recount` |
| Opening balance | What someone had left in the old system, on one date. Earlier grants are already in it. | `LeaveEntry`, kind `OPENING` |
| Probation | The first months of a job, until HR confirms, extends or ends it. The date alone decides nothing. | `Probation` |
| View | What a manager suggests about a probation. HR decides. | `Probation.view` |
| Exit | One person leaving once: how, why, the last day, the checklist, the letters. | `Exit` |
| Notice | Days between saying someone leaves and the last day. Counted from the day after. | `EmploymentPeriod.noticeFrom`, `lastDay` |
| Release | HR lets the person see their letters. | `EmployeeFile.releasedAt` |
| Share that left | Leavers against the average of the start and the end of the period. | `exit/numbers.ts` |
| Mark | One In or Out, with when it was made and when it arrived. | `Mark` |
| Attendance rule | Which group marks, how and on which shift. Everyone else counts as present on working days. | `AttendanceRule` |
| Shift | Hours someone works, with break and grace. One past midnight belongs to the day it starts. | `Shift` |
| Work site | A named place. A mark outside every site is taken and flagged. | `Site` |
| Correction | Another reading of a day, asked by the person and approved, or set by HR ("settled"). The marks stay. | `DayFix` |
| Sheet | One closed month of a legal entity, for payroll. It never changes; later corrections go into the next one. | `Sheet`, `SheetDay` |
| Day in lieu | A day off given for working on a day off or holiday. | `DayFix`, kind `LIEU`; `LeaveRule.forWorking` |
| Roster | A team's planned days for a week, one by one. Published, it replaces the work pattern. | `RosterDay` |
| Swap | Two people of one manager changing the same day with each other; both agree, then the manager approves. | `Swap` |
| Overtime | Hours past the shift, or on a day off, that a manager or HR approved. | `Overtime`; `SheetDay.overtime` |
| Company policy | A text people read, and accept when HR says so. Not a leave policy. | `CompanyPolicy`, `PolicyVersion` |
| Acceptance | Someone's yes to one version, with their password or signed on paper. | `PolicyAcceptance` |
| Letter on request | A letter that is neither an offer nor about being confirmed or leaving, such as proof of employment. | `EmployeeFile` and `LetterTemplate`, purpose `GENERAL`; `LetterRequest` |
| Letter number | Year and count, given when a letter is made, never given again. | `EmployeeFile.number` |
| Desk | A named team of employees that looks after things, such as IT. One of them is the lead. | `Desk`, `DeskMember` |
| Asset, item | One thing the company lends out, known by its tag. | `Asset` |
| Kind of item | Laptop, phone, access card: belongs to one desk and says what to fill in. | `AssetKind` |
| Entry | One step in an item's life: given, returned, lost. The last one says how it stands. | `AssetEntry` |
| Needs you | What waits for the desk: unanswered for three working days, damaged, lost or not received. The menu also counts items with people who are leaving. | `SHOWS` in `src/lib/desks/assets.ts` |
| Question | Something a person asks a desk. Not a test question. | `HelpQuestion` |
| Kind of question | Payslips, access to a tool: belongs to one desk, says who gets it first and in how many working days it is answered. | `HelpKind` |
| Private question | Only who answers it and who leads the desk can read it. | `readable` in `src/lib/desks/questions.ts` |
| Note | What a desk writes on a question for itself. The person never sees it, nor that there is one. | `HelpEntry` with step `NOTE` |
| Waiting for them | The desk asked something back; the clock stands still. | state `WAITING` |
| Mandate | What a lender asked for: so many field officers or calling agents, in one city, by a date. It is an opening with more fields. | `Mandate` |
| Recruiter | Staff user who sees only the mandates assigned to them, and the people in those. | role `RECRUITER` |
| Lender, city, state, agency | HR's lists for field hiring. | `FieldItem` |
| Sourcing | The first stage: someone is known, but a needed detail is missing or they haven't entered round 1. | `src/lib/field/stage.ts` |
| Exception | HR lets one person off one rule until one day. | `FieldException` |
| On hold | A mandate that waits: its days stand still, and nobody is added, moved in or passed. | `Mandate.holds`, opening `PAUSED` |
| Off-role | Works for us on an agency's payroll. They are on the chart and can be a manager; our leave, attendance, policies, probation and letters don't apply. Only HR who look after them see it. | `EmploymentPeriod.employerId` |
| First visit | A field officer's first visit, or a calling agent's first call, with its case number. It fills the place. | `FirstVisit` |
| Filled | As many first visits as places, those opened again not counted. It takes nobody new then, and HR closes it. | `placesFilled` |
| Backed out | Said yes, and left before 30 days in the job or before the first visit. Leaving on day 30 is not. | `backedOut` in `src/lib/field/visits.ts` |
| Selection form | The stage after the rounds: the person says yes and hands in their papers. Only while papers are switched on. | `PAPERS` |
| Paper | One identity or education paper somebody hands in for a mandate. Accepted, waiting, or asked for again. | `Paper` |
| Verification due | A police verification still owed after an accepted offer. Late from day 8. | `verificationsDue` |
| No new cases | Someone whose police verification has expired, until HR accepts a new one. | `noNewCases` |
| Audit pack | The accepted papers of the people of one lender, state or person, as a download with a list. | `Pack` |
| Agent | Once a day it finds what is open and writes the reminders. It decides nothing and sends nothing. | `src/lib/agent` |
| To send | The messages waiting for one person to send from their own WhatsApp. | `AgentMessage` |
| Accountable person | Who answers for the agent, with a stand-in. What nobody does or sends comes to them. | setting `agent` |
| Replaced | The place of someone who backed out, opened again. Not a new request. | `Replacement` |
| Kept apart | TDS and the agency's fee: recorded with the salary, never in a letter. | `OfferPay.apart` |
| Module | A part of Axiom a role opens: Campus drives, Openings, Time and leave and so on, 15 in all. | `src/lib/modules.ts` |
| See, Manage | The two levels of a module. Manage includes See. No access is neither. | `StaffRole.levels` |
| Reach | Whose records someone opens: organisations, jobs, mandates, employees. It belongs to the person, not the role. | `StaffAccess`, `EmployeeAccess` |
| Tick | What is never part of a module: Salary offered, Personal papers, Downloads. | `StaffRole.ticks` |
| Axiom's roles | Company Admin, HR, Field recruiter, Interviewer, Viewer, Organisation Admin. They can be copied, not changed. | `src/lib/roles/fixed.ts` |
| Given to | The people a job is given to, where their role reaches only jobs given to them. | `OpeningPerson` |
