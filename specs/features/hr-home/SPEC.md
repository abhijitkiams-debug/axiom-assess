# FEATURE SPECIFICATION (three shippable parts)

Status: Approved
<!-- Approved by the owner on 2026-12-30, with the defaults in its open questions. Each release still needs the owner's OK. -->

Parent: [docs/HRMS_PRD.md](../../../docs/HRMS_PRD.md) (FR-003, FR-040, FR-090). Builds on everything live up to release 18. The field officer document has [its own spec](../field-hiring/SPEC.md).

## 1. Feature Name
HR home: the menu in sections, a dashboard, and the organisation chart.

## 2. Problem
- The console menu is one list of up to 28 links, in the order they were built. On a phone it is one long strip to push sideways.
- Overview shows only tests. What waits for HR is spread over a dozen pages, so late things are found by chance.
- Axiom knows who reports to whom on any date, but nobody can see it as a picture. The directory shows neither a manager nor a team, and people without a manager go unnoticed.

## 3. User Stories
- As HR, I want to find a page by the stage a person is in: hiring, joining, working, leaving.
- As HR, I want one page that shows everything open, what is late, and who has it.
- As a leader, I want to see how hiring and headcount are going without asking for a sheet.
- As an employee, I want to see who someone is, whom they report to and who works with them.
- As HR, I want to see gaps in the reporting lines and fix them in one go.

## 4. Scope

### In scope
- **Part A: The menu in sections** (section 6A).
- **Part B: The dashboard** (section 6B).
- **Part C: The organisation chart and profiles** (section 6C).

### Out of scope
- Payroll, goals, reviews and courses themselves. Their sections are ready for them; each needs its own spec.
- Rating or ranking people. "Performance" on the dashboard means how hiring and HR are doing, not how a person is doing.
- A second reporting line (dotted line), budgeted empty seats, and drag and drop on the chart.
- Emails and WhatsApp reminders. Next phase, by the owner's word (2026-12-30).
- The employee's own menu (`/my`), except for the organisation chart. It is a separate, shorter menu.

## 5. Decisions

**From the owner (2026-12-30):** sections such as Hiring, Onboarding, Payroll, Training and performance, and Exit; a dashboard for HR with every open item and overall performance; reporting lines and profiles across the organisation, as Darwinbox has.

**Proposed, approved with this spec**

| # | Decision | Why |
|---|---|---|
| D1 | Eight sections: your five, plus People, Tests and Setup. | Employees, policies, tests and settings belong to none of the five. |
| D2 | A section shows only when it holds a page the person may open. Attendance and leave sit under **Time and payroll**, since pay is worked out from them. | No empty rooms, and your Payroll section is there from day one. |
| D3 | No address changes. | Links and bookmarks keep working. |
| D4 | The dashboard replaces Overview for HR and Company Admin. Today's test figures move to Results and analytics. Interviewers, viewers and colleges keep theirs. | One first page. |
| D5 | Each line on the dashboard is counted by the page it opens. | The number and the list can't disagree. |
| D6 | The dashboard shows what is late first, and the oldest first within it. | What needs doing, not what looks good. |
| D7 | The chart is drawn from the manager on each record. There is no second list to keep. | One truth, with its history. |
| D8 | Every employee sees the chart: name, job, department, location, work email, manager and team. Nothing else. | The directory shows most of this today. **New:** who reports to whom becomes visible to everyone who works here. |
| D9 | A photo is optional, added and removed by the person. | It is their face. Nobody is asked twice. |
| D10 | A department may have a head, who need not be anyone's manager. | The department's page can say who to go to. |

**Order (proposed):** A and B as release 19, C as release 20. Reports, already approved as release 19, becomes 21. The dashboard uses the headcount figures the Exits page has now, and gains the rest from Reports.

**Alternatives rejected**
- *Show Payroll and Performance as "coming soon".* A door that opens on nothing teaches people not to trust the menu.
- *Dashboard tiles each person arranges.* Nobody asked; one good order is less work for everyone.
- *A charting or org-chart package.* The tables, bars and lists Axiom has are enough.

## 6. Functional Requirements

### Part A: The menu in sections
- **FR-A1** The console menu is grouped like this. Counts such as "3 to answer" stay on the links.

| Section | Pages |
|---|---|
| (top) | Dashboard, My interviews, My record |
| **Hiring** | Openings, Drives, Candidates, Offers |
| **Tests** | Assessments, Question bank, Subjects, Colleges, Live monitor, Proctoring review, Results, Analytics |
| **Onboarding** | Joining |
| **People** | Employees, Organisation chart (Part C), Structure, Groups, Policies, Letters, Assets, Desks |
| **Time and payroll** | Attendance, Leave. Payroll joins when it is built |
| **Training and performance** | Probation, moved here from a tab of Exits. Training and improvement plans join from the field officer spec; goals and reviews later |
| **Exit** | Exits |
| **Setup** | Users, Settings, Pilot requests |

- **FR-A2** A section opens and closes. The one you are in is open; the rest stay as you left them on that device. A closed section shows the sum of the counts inside it.
- **FR-A3** On a phone, a Menu button opens the same sections, in place of the strip.
- **FR-A4** Each person sees exactly the pages they see today, no more and no fewer. Someone with fewer than eight pages sees no sections, only the list.

### Part B: The dashboard
- **FR-B1 Open items.** One line for each kind of thing that waits: how many, how many are late, how old the oldest is, and a link to that list. A line with nothing open is left out.

| Section | Lines | Late when |
|---|---|---|
| Hiring | Applicants nobody has looked at; interviews held without a scorecard; openings with places still to fill | 5 days; 2 days; past their last day |
| Hiring | Offers to approve; offers without an answer | 2 days; past the answer-by date |
| Onboarding | Joiners with documents missing; joining tasks; joiners on hold | Joining date within 3 days; past their date; 7 days |
| Time and payroll | Leave to answer; attendance corrections and swaps | 2 days; 2 days |
| Training and performance | Probation to decide | Past its end |
| People | Letters asked for; policies not accepted; items not confirmed; questions | 2 days; past due; 3 working days; past due |
| Exit | Resignations to answer; exit tasks; sign-ins still open after the last day | 1 day; past their date; at once |

- **FR-B2** Company Admin can change the days in the last column.
- **FR-B3** "Late" at the top shows the ten oldest late things by name, with who has each one and a link.
- **FR-B4 How we are doing.** Two rows of figures, each with the last 12 months beside it. Every figure opens its list and says in one sentence how it is worked out.
  - Hiring: places open, people joined, days from opening a job to a yes, share of offers accepted.
  - People: headcount, joined, left, attrition.
- **FR-B5** Hiring funnel across all open jobs: applied, moved forward, passed each stage, offered, accepted, joined. By job, source or HR person.
- **FR-B6** Filters: legal entity, location, department. They hold for the whole page.
- **FR-B7** HR for some places gets those people only. Private questions are never counted for someone who may not read them.
- **FR-B8** The lines and figures can be downloaded as a sheet.

### Part C: The organisation chart and profiles
- **FR-C1** The chart starts at the people without a manager and opens downwards, one level at a time. Each person shows name, job, department, and how many report to them directly and in all.
- **FR-C2** Finding a person opens the chart at them, with the line up to the top. "Show me" goes to yourself.
- **FR-C3** Two views: by manager and by department. The department view follows departments inside departments, each with its head and headcount.
- **FR-C4** HR can see the chart on any past or future date.
- **FR-C5** A **profile** for each person: photo if they added one, job, department, location, work email, joined on, the line above them, their team, and those with the same manager. HR also gets the link to the full record.
- **FR-C6** A **department page**: head, headcount, its locations, its people, the departments inside it, and for HR its open jobs and joiners.
- **FR-C7** The directory links to profiles and shows each person's manager.
- **FR-C8 Gaps**, for HR: people without a manager, people whose manager has left or is leaving, managers with more than 15 direct reports, departments without a head.
- **FR-C9** HR can give several people a new manager at once, from a date, with a reason. The reporting-loop check that exists applies. When a manager's exit is confirmed, the exit offers this.
- **FR-C10** The chart prints on paper and downloads as a sheet of people and managers.

## 7. Business Rules
- **BR-1** A menu hides nothing by itself: every page keeps its own check.
- **BR-2** A chart, profile, count or search never shows more of a person than the reader may see today, apart from the manager and team (D8).
- **BR-3** Somebody who has left is not on the chart after their last day. Their team shows under "Manager has left" until HR moves it, never as if it had no one above it.
- **BR-4** A change of manager is a dated change like any other: it carries a reason, is logged, and rewrites no history.
- **BR-5** A person can't change their own manager, nor HR their own.

## 8. User Journeys
1. **Morning.** HR signs in → sees 4 late: an offer 3 days without approval, two exit tasks, one question → opens each → the list is empty by ten.
2. **Review.** The founder opens the dashboard → picks Pune → sees 6 places open and 38 days to a yes → presses 38 → sees the people it was worked out from.
3. **Who is that?** Dev gets a mail from Meera → finds her on the chart → sees she leads Payments under Arun.
4. **A manager leaves.** HR confirms Arun's exit → "7 people report to Arun" → moves them to Meera from the day after → the chart on that date is right.

## 9. Edge Cases
- One person without a manager, or forty: the chart lists them all at the top.
- 300 people under one manager: shown in pages, never cut off without saying so.
- A person in more than one period, or rehired: once on the chart.
- A date before the import: "not known here", as on the record.
- A manager outside HR's places: shown by name and job, without a link to the record.
- A photo that isn't a photo, is too large or carries a location: refused, or the location removed.
- An open item finished by a colleague meanwhile: the list says so.
- No employees yet, or no openings: the dashboard says what to do first.
- One figure fails to load: the others still show, and it says so.

## 10. Data Requirements
Shape only; DESIGN.md settles it. One added migration for Part C: a photo (sealed, ADR-008) and a department's head. The days for "late" are settings. Counts and the chart are worked out when asked.

## 11. API Requirements
Server pages and actions for signed-in people. Photos open through a route that checks first. Two downloads: the dashboard's lines, the chart's people. Nothing here is public.

## 12. Acceptance Criteria
- **AC-A1** For every role, the set of links before and after is the same, apart from Dashboard, Structure and Probation, which existed as pages.
- **AC-A2** At 375 px every page is reached in two presses, and nothing scrolls sideways.
- **AC-B1** Every number equals the length of the list it opens, for every filter and for HR with some places only.
- **AC-B2** Something becomes late on the right day across weekends, holidays and time zones.
- **AC-B3** No name, count or download gives away a private question.
- **AC-C1** The chart on a past, present and future date matches one drawn by hand.
- **AC-C2** Direct and total counts are right after a move, an exit and a rehire.
- **AC-C3** An employee's profile, chart, search and download hold only what D8 lists, by page and by direct request.
- **AC-C4** Moving a team can't create a loop on any date, nor lose a person when two people do it at once.
- **AC-1** Every new page, action and download is in the two-company test.
- **AC-2** Every page works at 375 px and by keyboard alone, with loading, empty, error and success states.
- **AC-3** All existing tests pass.

## 13. Non-Functional Requirements
- **Speed:** dashboard and chart under 2 seconds with 1,000 people, 200 openings and 20,000 applicants.
- **Accessibility:** WCAG 2.2 AA. The chart is a real nested list, readable by a screen reader.
- **Security:** a review before Part C, because more people see who reports to whom.
- **Packages:** none new.

## 14. Risks

| Risk | Answer |
|---|---|
| The chart is only as good as the managers on record | Gaps (FR-C8) come with it |
| Employees are not in Axiom yet, so half the page is empty | It says what to do first; hiring works without them |
| The dashboard becomes slow as it counts more | One question to the database per line, run together, measured before release |

## 15. Open Questions
Each has a default, so none blocks design.
1. **May every employee see who reports to whom?** Default: yes (D8).
2. **Are the days in FR-B1 right for you?** Default: as listed; you can change them later.
3. **May managers have a dashboard of their own team?** Default: not yet. Approvals and My team do that job.

## 16. Definition of Done
Every acceptance criterion verified and recorded in TESTS.md. Security and code review in REVIEW.md. Each release needs the owner's OK.
