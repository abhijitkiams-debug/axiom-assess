# FEATURE SPECIFICATION

Status: Draft

Parent: [docs/HRMS_PRD.md](../../../docs/HRMS_PRD.md), FR-049. Release 20, after [run-the-day](../run-the-day/SPEC.md). Planned now because the lawyer and the committee need time.

## 1. Feature Name
Harassment cases (POSH).

## 2. Problem
The law asks a company to have a committee for complaints of sexual harassment, to keep them confidential, and to finish on time. On paper or in email, deadlines slip and the wrong people see things. In an HR system it is worse unless the case is out of reach of HR itself.

## 3. User Stories
- As someone who was harassed, I want to know who will read my complaint before I write it.
- As a committee member, I want each step and its date in one place.
- As the employer, I want to act on the committee's advice in time without seeing more than I need.

## 4. Scope

### In scope
The committee, a complaint, the case and its deadlines, its papers, the committee's report, the employer's action, the yearly figures.

### Out of scope
- Any other grievance. That is the helpdesk or the grievance committee.
- Deciding, scoring or summarising by AI. None of it, anywhere in this feature.
- Filing with the government's SHe-Box or the District Officer. A person does that.
- Messages by email. An email about a case would give it away.
- Recording hearings.

## 5. Decisions

**From the owner (2026-12-29):** a spec of its own, planned now. Cases are seen only by the committee, never by HR admins or Super Admins in Axiom.

**Proposed, approved with this spec**

| # | Decision | Why |
|---|---|---|
| D1 | Being on the committee is the only way in. No role opens a case, not even Company Admin. | The owner's rule. |
| D2 | Company Admin appoints the committee, but the appointment never opens cases that already exist. The committee's head lets a new member into each one. | Otherwise an admin could appoint themself and read everything. |
| D3 | A member who is a party or a witness, or whom either party objects to with reason, is taken off that case. | A fair hearing. |
| D4 | Case content is encrypted with a key of its own. | A database copy alone gives nothing away. **Honest limit:** whoever runs the server and holds that key could still open it. Company Admins inside Axiom can't. |
| D5 | Cases have their own log, which only the committee sees. The general log shows nothing, not even that a case exists. | A line in a log can be enough. |
| D6 | Deadlines are settings with a date they start, not code. | The law is changing, and some figures below aren't confirmed. |
| D7 | Anyone can complain, whoever they are. | Who the law protects is for the lawyer (section 9). The committee decides what falls under it. |
| D8 | A complaint without a name is not a case. The page says so and shows who to speak to. | It can't be heard fairly. |

**Alternatives rejected**
- *A private helpdesk category.* HR runs the helpdesk.
- *Only a page with contact details.* The owner wants cases in Axiom. That page still comes, and helps those who don't want to write.

## 6. Functional Requirements
- **FR-1** Committees by location: head, members, the outside member, and the dates each serves. Axiom warns when one is incomplete or a term ends within 60 days.
- **FR-2** A page everyone can open: what counts as harassment, who is on the committee, how to reach them, what happens next. It needs no search and no count is kept of who opened it.
- **FR-3** To complain: what happened, when, where, who, witnesses, files. It can be saved as a draft only its writer sees. Before sending, the page names everyone who will read it.
- **FR-4** A member can enter a complaint made on paper or in person, with the signed copy, also for someone who can't write it, or who has left.
- **FR-5** The outside member signs in as a guest, for the cases they sit on and nothing else, with two steps to sign in.
- **FR-6** A case shows its next step and its date. Steps: received, sent to the respondent, reply, conciliation if the person who complained asks, hearings, report, the employer's action, closed.
- **FR-7** The committee keeps papers, hearing dates, who sat, and notes. Fewer members than the law needs at a hearing: a warning before saving.
- **FR-8** The respondent sees what the committee sends them and can reply with files. Nothing else, and nothing before it is sent.
- **FR-9** The person who complained sees where the case is, what was sent to them, and can add to it or withdraw.
- **FR-10** The committee can ask the employer for something meanwhile, such as leave or a change of who someone reports to. The person who acts sees the request, not the case.
- **FR-11** The report goes to both parties and to one named person who acts for the employer. That person records what was done, by when.
- **FR-12** Yearly figures for the company's annual report: received, closed, open for more than 90 days, workshops held, action taken. Numbers only.
- **FR-13** When a case may be deleted, the head decides, and it is deleted for good.

## 7. Business Rules
- **BR-1** Outside those named above, a case does not exist: no page, count, search, download, error or log says otherwise.
- **BR-2** Nothing in a case appears on anyone's employee record, in a report, in a letter or in hiring.
- **BR-3** Axiom never closes a case or decides that a deadline has ended it. It shows what is late.
- **BR-4** Settling for money is not offered as an outcome of conciliation.
- **BR-5** Every opening of a case or paper is logged in the case, with who and when.
- **BR-6** "Export everything" (PRD FR-107) leaves cases out and says so. The committee exports its own.

## 8. Edge Cases
- The complaint is about the head, a member, a Company Admin or the owner. The page names who is left to read it before it is sent, and offers the outside member alone. If nobody is left, it gives the Local Committee's contact.
- It comes after the time limit: accepted, marked late; the committee decides on an extension.
- Either party leaves the company: the case goes on, on paper or through a member.
- Someone presses Send twice, or loses signal: one complaint, and the draft is kept.
- Two complaints about one event: linked by the committee, each still private to its writer.
- A shared computer: the page can be left with one press, and nothing shows in the menu afterwards.
- The complaint is withdrawn, or found to be false in bad faith: recorded as such by the committee, never by Axiom.

## 9. What the law asks
Research, not legal advice. **A labour lawyer must check this section before anyone uses it.** I read the Rules' text, not the Act's.

| Point | What sources say | How sure |
|---|---|---|
| Who needs a committee | Workplaces with 10 or more employees [1] | Several secondary sources |
| Time to complain | 3 months, up to 3 more for a reason [2] | Commentary; a change to one year has been proposed |
| Copy to the respondent | Within 7 working days [3] | Rules' text |
| Their reply | Within 10 working days [3] | Rules' text |
| Hearing | At least 3 members, with the head; no lawyers; after three missed hearings and 15 days' notice it may go on without a party [3] | Rules' text |
| Finishing | 90 days; two High Courts treat it as a target, not a cut-off [2] | Commentary |
| Employer acts | Within 60 days of the report [2] | Commentary |
| Breaking confidence | ₹5,000 [3] | Rules' text |
| Yearly report | The figures in FR-12 [3] | A summary of the Rules |
| Board's report | Companies also state complaint numbers and those open beyond 90 days, since July 2025 [4] | Commentary |

**Not confirmed:** when the report itself is due, the time to appeal, who must sit on the committee and for how long, the rules on conciliation, and how long papers are kept. One source says rules of February 2026 now protect men and transgender employees too; I could not find the notification or a second source.

Sources: [1] [Nishith Desai, research paper](https://nishithdesai.com/Content/document/pdf/ResearchPapers/Prevention_of_Sexual_Harassment_at_Workplace.pdf) (search extract) · [2] [Legal 500, statutory timelines](https://www.legal500.com/intelligence/india/employment-and-hr/statutory-timelines-under-the-posh-act-for-investigation) · [3] [The Rules, 2013](https://taxguru.in/corporate-law/sexual-harassment-women-workplace-rules-2013.html) · [4] [Mondaq, MCA notification](https://www.mondaq.com/india/discrimination-disability-sexual-harassment/1663212/mca-new-notification-on-posh-act-compliance) (search extract)

## 10. Data Requirements
Shape only; DESIGN.md settles it. Committee and members, case, who may open it, parties, papers, steps, its own log. Content sealed with a key of its own. Company lock and link checks as everywhere, plus a second lock by case.

## 11. API Requirements
Server actions and one file route, each checking the case's own list of people. A wrong id and a forbidden one give the same "not found", in the same time.

## 12. Acceptance Criteria
- **AC-1** For every role, Company Admin included, no page, count, search, download, log or error shows that a case exists. Tested over every page, route and action in the build.
- **AC-2** Someone added to the committee today can't open yesterday's case until the head lets them in.
- **AC-3** A member who is a party or a witness can't open the case, by page or direct request.
- **AC-4** Reading the database without the case key gives no names, words or files of a case.
- **AC-5** Every deadline is right across weekends and holidays, and follows a change in the settings from its date on.
- **AC-6** The respondent sees nothing before it is sent, and never the committee's notes.
- **AC-7** The yearly figures match the cases counted by hand.
- **AC-8** Every page works at 375 px and by keyboard alone, with loading, empty, error and success states.
- **AC-9** The two-company test covers all of it. All existing tests pass.

## 13. Non-Functional Requirements
- **Security:** its own threat model in DESIGN.md, two independent reviews, and an outside security test before real use.
- **Losing the key loses the cases.** How it is kept and restored is agreed with the owner before release and tried once.
- **Accessibility:** WCAG 2.2 AA. Plain, calm words, checked by the committee.

## 14. Dependencies
Before **building**: this spec approved. Before **real use**: the lawyer's read of section 9, the committee's names, and the committee's own walk through a made-up case.

Two-step sign-in doesn't exist in Axiom yet. The guest sign-in needs it, and payroll will too, so it is built here for both.

## 15. Open Questions
1. **Do you have a committee today, and for which offices?** Default: one per location, filled in by you.
2. **Who acts for the employer on a report?** Default: one person you name, who is not in HR.
3. **How long are papers kept?** Default: nothing is deleted until the lawyer says.
4. **Which languages must the page be in?** Default: English; the lawyer says whether more are needed.

## 16. Definition of Done
Every acceptance criterion verified and recorded in TESTS.md. Security and code review in REVIEW.md. Section 14 met. The owner's OK.
