# FEATURE SPECIFICATION (three shippable parts)

Status: Approved
<!-- Approved by the owner on 2026-12-28, with the defaults in section 16. -->

Parent: [docs/HRMS_PRD.md](../../../docs/HRMS_PRD.md), Release 2, Run the day (FR-040 to FR-044, FR-036, FR-080 to FR-083, FR-087, part of FR-007 and FR-090). Builds on [hrms-foundation](../hrms-foundation/SPEC.md) and [offer-and-join](../offer-and-join/SPEC.md).

## 1. Feature Name
Time and exit: leave, probation and leaving, attendance.

## 2. Problem
Axiom takes a person from application to employee, then stops. Nobody can ask for a day off, see a balance or know who is away. Nothing says when probation ends. Leaving is two dates and a reason typed by HR: no resignation, no handover, no relieving letter. Attendance lives in another sheet.

- **Part A: Leave and holidays.** First, because the other two need its numbers.
- **Part B: Probation and exit.** Needs the leave a person has left.
- **Part C: Attendance and shifts.** Needs leave and holidays to tell an absence from a day off.

Each part is useful alone and is its own release (12, 13, 14).

## 3. User Stories
- As an employee, I want to see what leave I have and ask for it from my phone.
- As a manager, I want to approve leave in one tap, knowing who else is away.
- As HR, I want each legal entity to follow its own policy without a spreadsheet.
- As HR, I want to be told before probation ends, not after.
- As an employee, I want to resign, know my last day, and leave with my letters.
- As HR, I want every handover done before the last day, not chased after it.
- As a field employee, I want to mark my day where I am, even without signal.
- As HR, I want one locked sheet a month to hand to payroll.

## 4. Scope

### In scope
**Part A (release 12):** work patterns, holiday lists, leave policies and types, balances, requests and approval, team calendar, opening balances from a file.
**Part B (release 13):** probation, resignation and the other ways of leaving, notice, handover checklist, closing access, relieving and experience letters.
**Part C (release 14):** marking attendance, corrections, shifts and rosters, overtime hours, the monthly sheet.

### Out of scope
- **Money.** No leave encashment amount, notice pay, overtime pay or settlement. Axiom gives days and hours; payroll (PRD Release 3) turns them into rupees.
- **Emails, WhatsApp and calendar invites.** On hold by the owner. Counts and lists inside Axiom do the job.
- **Selfie and face attendance.** It holds the most sensitive data for the least gain. Location at the moment of marking comes first.
- **Following anyone's location** between marks. Not now, not later.
- **Asset register, helpdesk, policies to sign, expenses.** The rest of PRD Release 2, one spec each. Until then, returning a laptop is a line on the exit checklist.
- **Exit interviews, a rehire flag, a leaver's own sign-in.** The last arrives with payslips. Until then HR hands over the letters.
- **Closing accounts in other tools.** They are checklist tasks until PRD Release 4.
- Live connection to biometric machines. Their file is read instead.
- Longer approval chains. One approver.

## 5. Decisions

**From the owner (2026-12-28)**
- All three parts are planned together, in the order leave, exit, attendance.
- We have office staff on a fixed week, field staff with different days off, and some rotating shifts.
- There is a written leave policy to share, a suggested one is wanted too, and policies differ by legal entity.
- Email and calendar work stays on hold (2026-12-24).

**Approved with this spec (owner, 2026-12-28)**

| # | Decision | Why |
|---|---|---|
| D1 | Policies are settings, attached to the groups that already exist. The first that fits a person is theirs. | Each entity keeps its own policy, and a person who moves gets the right one the same day. |
| D2 | A balance is a list of entries, never a stored total: earned, taken, carried, lapsed, corrected. | Anyone can see why the number is what it is. Changing a policy never rewrites the past. |
| D3 | Days off come from a repeating pattern of one to six weeks. | One idea covers a fixed week, a Saturday crew and a rotating shift. Leave counts correctly before rosters exist. |
| D4 | The manager approves. If there is none, or they are away, the next manager up or HR can. | No request waits on someone's holiday. |
| D5 | Colleagues see "Away", never the kind of leave or the reason. | Illness and family matters are private. |
| D6 | Maternity, adoption, miscarriage and similar leave is given by HR, not asked for in the open list. The manager sees dates only. | No need to record anyone's gender, and nobody has to explain themselves to their manager. |
| D7 | Nobody passes or fails probation on their own. When the date passes with no decision, HR sees it as overdue. | Confirming or ending a job is a person's decision. |
| D8 | Someone can withdraw a resignation until HR confirms the last day. After that HR must agree. | Fair to both sides. |
| D9 | Only chosen groups mark attendance. Everyone else counts as present unless on leave. | Office staff need no daily ritual. |
| D10 | Location is taken only when someone presses the button, only for groups that need it, and is deleted after 90 days. | Enough to settle a question about a day. Not surveillance. |
| D11 | A closed month is never edited. Corrections go into the next one. | Payroll can trust it. Same rule as PRD FR-059. |

**Alternatives rejected**
- *Three separate specs.* They share patterns, balances and approvals; written apart they would disagree.
- *Attendance first.* Without leave and holidays every day off would show as an absence.
- *Fixed Indian leave rules in code.* State laws differ, and the new Codes are still settling.

## 6. Functional Requirements

### Part A: Leave and holidays
- **FR-A1** Work patterns: each day of a one-to-six-week cycle is working, half or off, with a start date. A pattern is given to groups; HR can give one person their own from a date.
- **FR-A2** Holiday lists by location and year. A holiday is fixed or optional; the policy says how many optional ones a person may pick. HR can copy last year's list and correct it.
- **FR-A3** A leave policy has a name, the groups it covers, the month its year starts, and its leave types. Policies are in order; the first that fits applies. People no policy fits are listed for HR.
- **FR-A4** A leave type holds: name, paid or not; days a year; given at the start of the year, monthly, or by days worked; half days allowed; most in one go; notice needed; a document after so many days; carry-forward limit; what happens to the rest (lapse, or marked for encashment); whether it is open during probation; whether days off inside it count; who may ask (D6).
- **FR-A5** Axiom offers a starting policy (section 9). HR edits it before switching it on. A policy below a legal minimum in that section shows a warning, and saving it is logged.
- **FR-A6** Joining or leaving mid-year gives a fair share, rounded to half a day.
- **FR-A7** An employee sees each balance, what makes it up, what is booked, and the balance on any later date.
- **FR-A8** To ask: type, dates, half day (first or second), an optional note, a document if needed. Before sending they see the days it will use and which days inside it are free.
- **FR-A9** Not enough balance: they are told, and may ask for the rest as unpaid.
- **FR-A10** The approver sees the request, the balance after it and who else in the team is away, then approves, or turns down with a reason. Several can be approved at once.
- **FR-A11** An employee can cancel leave that has not started. Once it has, the approver agrees. Days go back.
- **FR-A12** HR can record leave for someone, correct a balance with a reason, and give days, such as for working on a holiday, with an end date.
- **FR-A13** Team calendar: a month for the manager and for each employee's own team, showing Away, holidays and days off.
- **FR-A14** At year end each policy prepares what carries, lapses or is marked for encashment. HR checks and confirms it; it counts once.
- **FR-A15** Opening balances come in through the importer that exists: matched columns, preview, check sheet against the old system, undo.
- **FR-A16** HR can list and download leave taken, balances and requests waiting, within the people they may see.
- **FR-A17** Changing a holiday, pattern or location recounts leave that is still ahead, gives back days no longer needed, and says so. Past leave stays.

### Part B: Probation and exit
- **FR-B1** Probation length by legal entity and employment type. It starts on joining. HR sees who is due in 30 days and who is overdue.
- **FR-B2** The manager is asked for a view: confirm, extend or end, with a note. HR decides. An extension needs a new date and a reason.
- **FR-B3** Confirming can make a letter from a template. Ending opens an exit.
- **FR-B4** An employee can resign from My record: the last day they would like, a reason from a short list, a note, and their password to confirm. Their manager and HR see it at once.
- **FR-B5** HR can open an exit for: resignation, dismissal, retrenchment, end of contract, retirement, death, or not coming to work. Each has its own checklist and its own words.
- **FR-B6** Notice days come from a policy by entity, employment type and probation. Axiom works out the last day. HR confirms it, or changes it with a reason: early release, notice given up, or extended.
- **FR-B7** The confirmed dates are the notice and last-day dates the employee record has today. They are entered in one place only.
- **FR-B8** A checklist starts from a template: task, owner, days before or after the last day. Owners are HR, the manager or a named person, and they tick it under My tasks, as with joining.
- **FR-B9** HR sees all exits by last day, what is open, what is late, and who still reports to the person leaving.
- **FR-B10** Their Axiom sign-in closes at the end of the last day. HR can close it at once.
- **FR-B11** The exit shows leave left on the last day, by type, and the date final wages are due (section 9).
- **FR-B12** Relieving and experience letters come from templates and are signed off by HR once the checklist conditions are met. HR can release them earlier with a reason.
- **FR-B13** An exit can be cancelled until the last day has passed. Dates and checklist go; the history stays.
- **FR-B14** Leave asked for during notice needs HR as well as the manager.
- **FR-B15** Joiners, leavers and the share leaving, by month, entity, department and reason. Every number opens its list.

### Part C: Attendance and shifts
- **FR-C1** HR chooses which groups mark attendance and how: web or phone, phone with location, or a file from a device.
- **FR-C2** One button: In, then Out. The page shows today, this week and anything missing.
- **FR-C3** Without signal the mark is kept on the phone and sent later. It carries both times, and shows as late-sent.
- **FR-C4** With location on, the phone's place and its accuracy are kept with the mark. HR can name sites with a distance; outside it the mark is accepted and flagged, never refused.
- **FR-C5** A device file is read with the importer's column matching. Reading the same file twice adds nothing.
- **FR-C6** Shifts: name, start, end, break, minutes of grace. A shift may cross midnight; its hours belong to the day it started.
- **FR-C7** Rosters: the manager or HR fills a week for a team from the pattern, changes days, and publishes. People see theirs and later changes. Two people may ask to swap; the manager approves.
- **FR-C8** Each day has one state: present, half day, leave, holiday, day off, absent or incomplete, worked out from marks, shift, leave, holidays and pattern, with the reason shown.
- **FR-C9** An employee asks to correct a day with a reason; the manager approves. The first marks are kept.
- **FR-C10** Hours beyond the shift count as overtime only once the manager approves. Axiom warns HR at the limits in section 9.
- **FR-C11** Working on a day off or holiday can give a day back, if the policy says so.
- **FR-C12** Month end: HR sees days incomplete, waiting or odd, by entity; settles them; closes the month. The sheet lists for each person the days present, on each leave, unpaid and absent, and overtime hours, and downloads for payroll.
- **FR-C13** Corrections after closing go to the next month's sheet, marked with the day they are for.

## 7. Business Rules
- **BR-1** Nobody approves their own leave, probation, exit, attendance or roster swap, or changes their own balance.
- **BR-2** HR act only within the people they may see. Company Admin and HR who see everyone keep policies, patterns and templates.
- **BR-3** One day can't be on two leaves. Two halves may be.
- **BR-4** A balance never goes below zero, unless HR records it with a reason.
- **BR-5** Dates follow the company's time zone.
- **BR-6** Someone with people reporting to them can't leave until those people have a new manager. As today.
- **BR-7** Unreturned things never hold back final wages in Axiom. They are shown apart.
- **BR-8** A resignation is seen by the person, their managers and HR in scope. Nobody else, until HR confirms the last day.
- **BR-9** Leave documents are sealed like offer documents, open to HR and never the manager, logged when opened, and deleted one year after that leave year ends.
- **BR-10** Employee records are not deleted. How long the law wants them kept is for the lawyer; until then nothing goes on its own.
- **BR-11** Only a person confirms, ends, dismisses or marks someone as not coming to work. Axiom shows dates and facts.
- **BR-12** Every decision is logged with who, whose, when, from and to.

## 8. User Journeys
1. **Set up.** HR opens the starting policy → changes it to match entity one → copies it for entity two → adds holidays by location → loads opening balances → checks them → switches it on.
2. **Ask.** Dev, in the field, opens My leave → picks Thursday to Monday → sees "3 days; Sunday and the holiday are free" → **Ask**. His manager sees one other person away and approves.
3. **Confirm.** Meera's probation ends in 30 days → her manager says confirm → HR confirms → she signs for her letter.
4. **Leave.** Arun resigns → HR confirms Friday 26 March → tasks go to his manager and IT → his two reports get a new manager → at the end of that day his sign-in closes → HR sees "6 days of leave left; final wages due Tuesday 30 March" → letters are released.
5. **Mark.** A field employee presses In at a client's site with no signal → it goes later, marked late-sent.
6. **Close.** On the 1st HR settles nine odd days, closes the month and hands over the sheet.

## 9. Legal minimums and the starting policy
Research, not legal advice. I could not open the official text of the Codes, so these come from the secondary sources below. **A labour lawyer must check this section before Part A goes live with real people.** State Shops Acts seem still to apply beside the Codes, and the better benefit wins, so each state needs a look.

| Point | What sources say | How sure |
|---|---|---|
| Annual leave | One day for every 20 worked, after 180 days in the year [1] | Several sources |
| Carry-forward | Up to 30 days under the Code; up to 45 in Karnataka and Maharashtra [1][2] | Sources agree on 30; one adds that refused leave carries without limit |
| Unused leave on leaving | Paid by the second working day, even before 180 days; two months on retirement or death [1] | One source |
| Maternity | 26 weeks for the first two children; 6 weeks after miscarriage; 12 weeks for adoption at any age since a March 2026 ruling [3][4] | Several sources |
| Hours | 48 a week; overtime at double, at most 144 hours a quarter; one rest day a week [5] | Several sources; states vary |
| Probation | 6 months, up to 3 more [6] | One source; model orders, and who they bind is unconfirmed |
| Service certificate | Within 10 days of leaving [6] | Two sources |
| Location and biometric data | Employment may be a ground without consent, but untested for attendance; the data law's main duties start 13 May 2027 [7] | Unsettled |

**Suggested starting policy, for HR to change.** Bold is my suggestion where the law sets no number I could confirm.

| Type | Days a year | Given | Unused |
|---|---|---|---|
| Earned | **18** | 1.5 a month | Carry up to 45; the rest marked for encashment |
| Casual | **8**, at most 3 together | Start of year | Lapses |
| Sick | **12**, document after 2 days | Start of year | Lapses |
| Day in lieu | As worked | When approved | Lapses after **60 days** |
| Maternity, adoption, miscarriage | 26, 12 and 6 weeks | By HR | Not applicable |
| New father | **10** | By HR | Lapses |
| Bereavement | **5** for close family | On asking | Not applicable |
| Unpaid | As approved | On asking | Not applicable |

Holidays: **10** a year by location, including 26 January, 15 August and 2 October, plus **2** optional. The year runs January to December. Probation 6 months; notice **30 days in probation, 60 after**.

Sources: [1] [taxclue, section 32](https://www.taxclue.in/blog/section-32-osh-code-2020-annual-leave-with-wages/) · [2] [Bar and Bench, old statutes and new codes](https://www.barandbench.com/law-firms/view-point/when-old-statutes-meet-new-codes-the-conundrum-with-indias-labour-codes-and-state-specific-legislations) · [3] [India Briefing, maternity](https://www.india-briefing.com/news/maternity-benefits-india-5765.html) · [4] [HSF Kramer, adoption ruling](https://www.hsfkramer.com/notes/employment/2026-posts/india-supreme-court-holds-age-based-restriction-on-maternity-benefits-for-adoptive-mothers) · [5] [Business Today, the four codes](https://www.businesstoday.in/latest/economy/story/bt-explainer-the-centre-has-notified-the-rules-under-the-four-labour-codes-heres-what-it-means-530658-2026-05-09) · [6] [India Briefing, model standing orders](https://www.india-briefing.com/news/model-standing-orders-2026-india-compliance-guide-44800.html) · [7] [Chambers, legitimate use](https://chambers.com/articles/navigating-the-legitimate-use-exemption-for-employee-data-under-the-digital-personal-data-protection). Only 1, 2 and 6 were opened; the rest were read through search extracts. Final wages: PRD section 8.

## 10. Edge Cases
- Someone moves entity, location or manager with leave waiting or booked: the policy and approver of each day apply; the balance goes with them. A type the new policy lacks is shown to HR.
- Two managers answer at once, or Ask is pressed twice: one answer, one request.
- Leave across a year end uses each year's balance for its own days.
- Leave across a holiday added later: recounted (FR-A17).
- The manager leaves with requests waiting: they go to the new manager.
- A person with no manager: HR approves.
- Earned leave already taken in advance when someone resigns: shown to HR as days owed. No money is worked out.
- A last day that falls on a day off or holiday: allowed; the wages date counts working days only.
- A death: no notice, no resignation words, no tasks to the person; the emergency contact is shown to HR.
- Someone resigns, then stops coming: HR changes the kind of exit and both stay in the history.
- Rehired later: balances start new; the old ones stay in history.
- In without Out, two Ins, a phone clock set wrong, a shift over midnight, a device file with unknown numbers: shown as incomplete or listed by row, never guessed.
- A month closed while a request is waiting: closing lists it first.
- An interviewer or approver of offers leaves: open interviews and approvals are listed on the exit.

## 11. Data Requirements
Shape only; DESIGN.md settles it. All additive, one migration per part.
- **Part A:** pattern and who has it from when, holiday list, policy, leave type, balance entry, request and its days, sealed document.
- **Part B:** probation and its decision, exit, exit task (or joining tasks made to serve both), letters in the store that exists.
- **Part C:** attendance mark, shift, roster day, correction, site, closed month.
- Dates of leaving stay on `EmploymentPeriod`. People, groups, managers and access rules are the ones that exist.
- Every table carries its company, its lock and link checks.

## 12. API Requirements
Server actions for signed-in people. Marking attendance needs its own small route, so it can be resent safely and never counted twice. Files open only through a route that checks and logs first. Outside someone's access: "not found". Nothing here is public.

## 13. Acceptance Criteria

### Part A
- **AC-A1** The same request gives the right number of days for a fixed week, a Saturday crew and a rotating shift, across holidays and half days.
- **AC-A2** Every balance equals the sum of the entries it shows, on any date.
- **AC-A3** Two entities with different policies each follow their own; a person who moves between them changes on that day, and the past does not.
- **AC-A4** Nobody approves their own leave or sees a colleague's kind of leave, by page or by direct request.
- **AC-A5** Year end run twice changes nothing the second time.
- **AC-A6** Pressing Ask or Approve twice, or at the same moment, uses the days once.
- **AC-A7** Imported balances match the old system's totals on the check sheet, and undo removes them.
- **AC-A8** The owner's real policy can be entered as settings, with no code change.

### Part B
- **AC-B1** A probation date never confirms or ends anyone by itself.
- **AC-B2** From resignation to letters, no name, date or place is typed twice.
- **AC-B3** A leaver can't sign in after the last day, or from the moment HR closes access.
- **AC-B4** The date final wages are due is right across weekends, holidays and patterns.
- **AC-B5** A resignation is invisible to everyone outside BR-8, by page, count, search and download.
- **AC-B6** Cancelling an exit leaves the record as it was, with the history kept.

### Part C
- **AC-C1** A mark sent twice, or late from a phone, counts once, on the right day.
- **AC-C2** A shift over midnight, a half day's leave and a holiday each give the right state.
- **AC-C3** A closed month can't change by any route; a later correction appears in the next sheet.
- **AC-C4** The sheet's totals equal the days it lists, for each person.
- **AC-C5** Location is never asked of a group that doesn't need it, and is gone after 90 days.
- **AC-C6** One full month is run beside the old sheet and every difference is explained. *(PRD Release 2's finish line)*

### All parts
- **AC-1** Every new page, action and download is in the two-company test. None returns or changes the other company's data.
- **AC-2** For each role, a test confirms what can be seen and done.
- **AC-3** Every page works at 375 px and by keyboard alone, with loading, empty, error and success states.
- **AC-4** All existing tests pass. Hiring, offers and joining behave as before.

## 14. Non-Functional Requirements
- **Speed:** everyday pages under 2 seconds with 1,000 employees and three years of entries. 1,000 people marking In within ten minutes, with tests running, slows neither; the load test runs before Part C goes live.
- **Security and privacy:** a review before each part. Leave reasons, documents, exits and location are the sensitive items.
- **Accessibility:** WCAG 2.2 AA. **Packages:** none new expected.

## 15. Dependencies and Risks

| Risk | Answer |
|---|---|
| **Nobody can use this until employees are in Axiom with sign-ins.** That move is still open | Move people in and give sign-ins while Part A is built |
| A wrong rule gives people wrong leave | Entries show their working; the owner's policy is the test case; the lawyer reads section 9 |
| Without email, a manager may miss a request | A count on every page, and HR sees what has waited more than 3 days |
| Attendance feels like surveillance | D9 and D10, said plainly on the page |
| Part C is the largest | It goes last. Rosters can become their own release if design shows the need |

## 16. Open Questions
Each has a default, so none blocks design.
1. **What is your written leave policy?** Default: the one in section 9 until you share yours. Needed before Part A goes live.
2. **Which states do you have offices in?** Default: one holiday list per location, filled in by HR. The lawyer needs this for section 9.
3. **Who lets someone go early or changes a last day?** Default: HR, with a reason, after hearing the manager.
4. **How long must notice be?** Default: section 9.
5. **Do you have biometric machines, and which make?** Default: build the file reader against a common layout, and check it with a real file before release.
6. **Do contractors get leave and mark attendance?** Default: no leave; attendance only if HR adds their group.

## 17. Definition of Done
Every acceptance criterion verified and recorded in TESTS.md. Security and code review in REVIEW.md. Each part is live and used before the next goes live, and each release needs the owner's OK.
