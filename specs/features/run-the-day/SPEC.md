# FEATURE SPECIFICATION (four shippable parts)

Status: Approved
<!-- Approved by the owner on 2026-12-29, with the defaults in section 16. -->

Parent: [docs/HRMS_PRD.md](../../../docs/HRMS_PRD.md), what is left of Release 2, Run the day (FR-045 to FR-047, FR-090, part of FR-091). Builds on [hrms-foundation](../hrms-foundation/SPEC.md), [offer-and-join](../offer-and-join/SPEC.md) and [time-and-exit](../time-and-exit/SPEC.md). Harassment cases (FR-049) have [their own spec](../harassment-cases/SPEC.md).

## 1. Feature Name
Run the day: policies and letters, assets, helpdesk, reports.

## 2. Problem
Axiom knows who works here, when they are away and when they leave. The rest of an HR day still happens elsewhere. Nobody can prove who has read a policy. A letter for a bank or a landlord is written by hand. Who holds which laptop is in a sheet, so it is missed when someone leaves. Questions to HR and IT arrive in chat and get lost. And "how many people do we have?" takes an afternoon.

- **Part A: Policies and letters** (release 16).
- **Part B: Assets** (release 17).
- **Part C: Helpdesk** (release 18). Uses the desks Part B sets up.
- **Part D: Reports** (release 19). Last, because it counts what the others hold.

Each part is useful alone and is its own release.

## 3. User Stories
- As HR, I want to publish a policy and see who has not accepted it.
- As an employee, I want a proof-of-employment letter without chasing anyone.
- As IT, I want to know what each person holds, and get it back before their last day.
- As an employee, I want to ask a question once and see who has it.
- As HR, I want every number to open the list of people behind it.

## 4. Scope

### In scope
Sections 6A to 6D.

### Out of scope
- **Money.** No asset value, wear or deduction. No salary in a letter. Expenses come with payroll.
- **Emails, WhatsApp and calendar.** On hold by the owner. Counts and lists inside Axiom do the job. So reports are saved, not sent on a schedule.
- **Aadhaar or other outside signing.** Accepting a policy uses the person's own sign-in and password, as resigning does.
- **Laptop control** (lock, wipe). Buying and stock-keeping. Barcode scanning.
- **Live chat, a knowledge base, an assistant that answers.** Policies are searchable; that covers the first step.
- **A report builder.** Fixed reports with filters. If the same request comes up that they can't answer, that is the time to add one.
- **Leavers signing in for their documents.** It arrives with payslips.

## 5. Decisions

**From the owner (2026-12-29)**
- All of "Run the day", payroll, and goals and reviews are wanted. All four pieces here are wanted.
- Harassment cases: a spec of their own, planned now.

**Order (proposed):** this spec, then payroll, then goals and reviews. Payroll needs names and answers from outside (section 16) that can be collected while this is built. Reviews lead to raises, which need payroll.

**Proposed, approved with this spec**

| # | Decision | Why |
|---|---|---|
| D1 | A policy goes to the groups that already exist. | "Everyone in Pune" stays right as people move. |
| D2 | A published version never changes. A new version says whether people must accept again. | Proof is worthless if the text can change afterwards. |
| D3 | Accepting is the person's own act. HR can record a signed paper copy, marked as such, never accept for them. | Otherwise it proves nothing. |
| D4 | Not accepting has no automatic consequence. HR and the manager see it. | Only a person decides about a person. |
| D5 | A **desk** is a named team, such as IT or Admin, with members. It looks after kinds of asset and kinds of question, and sees only those. | IT needs no access to employee records to hand out a laptop. |
| D6 | An asset's history is a list of entries, never edited: given, received, returned, damaged, lost. | The same idea as leave. It answers "who had it in March?" |
| D7 | Unreturned assets never block wages or the last day. They show on the exit. | PRD FR-085. A deduction needs a lawful basis. |
| D8 | A question can be marked private. Then only its answerer and the desk's lead see it, not the whole desk, not the person's manager. | Some questions are about the manager. |
| D9 | Harassment is not a helpdesk category. The page names the committee and how to reach it. | A complaint must never land with the wrong people. |
| D10 | Every number is counted by the same rule as the list it opens. | They can't disagree. |

**Alternatives rejected**
- *Buy a helpdesk tool.* It would need its own copy of people, managers and leavers.
- *One "request" for letters, assets and questions.* They end differently: a document, a thing, an answer.

## 6. Functional Requirements

### Part A: Policies and letters
- **FR-A1** HR writes a policy in Axiom or uploads a PDF: name, version, start date, groups, whether it must be accepted and by when, and a date to review it.
- **FR-A2** A policy is a draft until published. Publishing shows how many people it reaches.
- **FR-A3** People see the policies that apply to them, search them, and read them on a phone.
- **FR-A4** Accepting asks for the password and keeps the person, the version, the time and the text's fingerprint. They can open what they accepted at any time.
- **FR-A5** What waits to be accepted shows as a count in the menu. New joiners, and people who move into a group, get its policies with a due date counted from that day.
- **FR-A6** HR sees who has accepted, who is late and who joined since; managers see their own people. HR can download the list.
- **FR-A7** Employees ask for a letter from a list HR chooses (for example, proof of employment or of address) and may say who it is for. HR checks the preview and releases it, or turns it down with a reason.
- **FR-A8** HR can issue a letter to one person or to several at once, from the templates that exist. A preview comes first; people with a missing detail are listed and left out.
- **FR-A9** "My documents" holds each person's own released letters and accepted policies.
- **FR-A10** Each letter carries a number. HR can look up a number to confirm a letter is real.

### Part B: Assets
- **FR-B1** Company Admin or HR sets up desks and their members, one of them the lead.
- **FR-B2** Kinds of asset (laptop, phone, access card) belong to a desk and say which details to fill in, such as a serial number.
- **FR-B3** An item has a kind, a tag unique in the company, details, a location and a state: in stock, with someone, in repair, lost, retired.
- **FR-B4** Items come in from a file, through the importer that exists: matched columns, preview, undo.
- **FR-B5** The desk gives an item to a person; the person confirms they have it, or says they don't. After 3 working days unanswered it shows to the desk.
- **FR-B6** Returning records the condition. An item goes back to stock before it goes to someone else.
- **FR-B7** People see what they hold and can report it damaged or lost. The desk decides what happens next.
- **FR-B8** When an exit is confirmed, everything the person holds is listed on it, with a task for each desk due on the last day. The letters can wait for it, if HR marks it so.
- **FR-B9** A joining checklist can ask a desk for a kind of item, so it is ready on day one.
- **FR-B10** Desks see who holds what within their kinds, and download it. HR sees it on the employee's record.

### Part C: Helpdesk
- **FR-C1** A desk has kinds of question, each with a time to answer in working days, who gets it first, and whether it is always private.
- **FR-C2** To ask: a kind, a subject, the question, files if needed. The policies that match the subject are shown before sending.
- **FR-C3** The person sees who has it, when an answer is due, and every reply.
- **FR-C4** The desk replies, writes notes only it can see, hands it to a colleague or to another desk with a reason, and closes it with an answer.
- **FR-C5** The person can open it again within 7 days. After that they ask anew.
- **FR-C6** What is late shows first to the answerer, then to the lead. The clock stops while the desk waits for the person.
- **FR-C7** When an answerer leaves or is away, their questions show to the lead to hand on.
- **FR-C8** The lead sees how many came, how long they took and how many were late, by kind.
- **FR-C9** Closed questions and their files are deleted after a time the company sets.

### Part D: Reports
- **FR-D1** Headcount on any date, joiners, leavers, attrition, probation due, leave owed in days, absence, and policies not accepted.
- **FR-D2** Filters: legal entity, location, department, grade, employment type, period. Split by any one of them.
- **FR-D3** Every number opens its list. The list can be downloaded.
- **FR-D4** Each report says in one sentence how it is worked out.
- **FR-D5** A set of filters can be saved under a name and shared with others who may open reports. Each reader gets the numbers of the people they may see.
- **FR-D6** The first page shows four numbers and how they moved in 12 months.

## 7. Business Rules
- **BR-1** Nobody accepts a policy for someone else, releases a letter to themselves, or gives an asset to themselves.
- **BR-2** Access follows the rules that exist: HR within its entities and locations, managers for their own people. A desk adds only its own assets and questions, never a record.
- **BR-3** A letter states only what is on the record. HR corrects the record, not the letter.
- **BR-4** Attrition = people who left in the period ÷ average headcount in it. People who never started are not leavers.
- **BR-5** Who held an asset, and who accepted a policy, stays as long as the employee record.
- **BR-6** Every decision is logged with who, whose, when, from and to. Opening a private question is logged too.

## 8. User Journeys
1. **Policy.** HR uploads the travel policy → picks "Everyone" → due in 14 days → sees "reaches 412 people" → publishes. Dev reads it on the phone and accepts with a password. HR sees 388 of 412.
2. **Letter.** Meera asks for a proof of employment for a bank → HR previews it, releases it → it is in My documents.
3. **Laptop.** IT gives LAP-0142 to Arun → he confirms. He resigns → the exit lists it → IT takes it back, condition good → the task is done.
4. **Question.** Chitra asks why a day shows as unpaid, marks it private → HR has two working days → the reply comes on day one → she closes it.
5. **Report.** HR opens attrition for last year, split by department → presses 7 in Sales → sees the seven people.

## 9. Edge Cases
- A policy gets a new version while someone is reading the old one: they are told and shown the new one.
- Someone moves out of a policy's group: what they accepted stays; they are not chased for the rest.
- Someone on long leave: the due date starts when they are back.
- An uploaded PDF that is locked, broken or too large: refused, with the reason.
- Two people give out the same item at once: one succeeds.
- A person says they never got an item: it goes back to the desk as "not received", not to stock.
- An item turns up after it was lost, or after its holder left.
- A desk loses its last member: Company Admin and HR see it, and its questions and items stay visible to them.
- A question handed to another desk while private stays private.
- A question about the lead: the person can pick HR's desk instead.
- A record corrected later changes a past headcount. The report says so; a downloaded file keeps what it said then.
- Rehired people: counted once in headcount, and as a joiner each time.

## 10. Data Requirements
Shape only; DESIGN.md settles it. One added migration for each part.
- **A:** policy, its versions and groups, acceptance; letter requests; `EmployeeFile` and `LetterTemplate` learn new purposes.
- **B:** desk and members; asset kind, asset, asset entry; exit and joining tasks learn to belong to a desk.
- **C:** kind of question, question, message, sealed file.
- **D:** saved report. Numbers are worked out when asked, from the records that exist.
- Every table carries its company, its lock and link checks. Files are sealed (ADR-008).

## 11. API Requirements
Server actions for signed-in people. Files open only through a route that checks and logs first. Outside someone's access: "not found". Nothing here is public.

## 12. Acceptance Criteria

### Part A
- **AC-A1** The text someone accepted can be shown exactly as it was, after later versions.
- **AC-A2** Nobody can accept for someone else, by page or direct request.
- **AC-A3** Someone who joins a group today gets its policies today, once.
- **AC-A4** A letter can't be released with an empty or wrong detail, nor by the person it is for.
- **AC-A5** Issuing to 200 people gives 200 right letters, or says who was left out and why.

### Part B
- **AC-B1** An item is with one person at most, also when two people act at once.
- **AC-B2** Who held an item on a past date is right after returns, repairs and a loss.
- **AC-B3** Every item a leaver holds is on their exit, also one given after it began.
- **AC-B4** A desk member without HR access sees names and assets, and nothing else of a record.

### Part C
- **AC-C1** A private question is invisible to the rest of the desk, managers and other HR, by page, count, search and download.
- **AC-C2** The due time is right across weekends, holidays and waiting.
- **AC-C3** A desk member sees only their desk's questions.
- **AC-C4** Notes for the desk never reach the person who asked.

### Part D
- **AC-D1** Every number equals the length of the list it opens, for every filter.
- **AC-D2** Two readers of one saved report each see only the people they may see.
- **AC-D3** Headcount on a past date matches a list worked out by hand.

### All parts
- **AC-1** Every new page, action and download is in the two-company test.
- **AC-2** For each role, a test confirms what can be seen and done.
- **AC-3** Every page works at 375 px and by keyboard alone, with loading, empty, error and success states.
- **AC-4** All existing tests pass. Nothing that is live behaves differently.

## 13. Non-Functional Requirements
- **Speed:** everyday pages under 2 seconds with 1,000 people, 50 policies, 3,000 items, 20,000 questions and three years of history.
- **Security and privacy:** a review before each part. Private questions and their files are the sensitive items.
- **Accessibility:** WCAG 2.2 AA. **Packages:** none new expected.

## 14. The law
Research, not legal advice.
- Firms with 20 or more workers need a **grievance committee** under the Industrial Relations Code; a worker may complain within a year, and the committee aims to finish in 30 days. [1][2] The helpdesk does not replace it. HR can add a "Grievance" kind, always private, that goes to a desk made of the committee's members. The lawyer says whether that is enough.
- The data law's main duties start 13 May 2027 (PRD section 8). FR-C9 is there for it.

Sources: [1] [Industrial Relations Code, text](https://www.indiacode.nic.in/bitstream/123456789/22040/1/aa202035.pdf) · [2] [Chambers, works committees and grievance redressal](https://chambers.com/articles/works-committees-and-grievance-redressal-under-the-industrial-relations-code-2020-2). Read through search extracts, not in full.

## 15. Risks

| Risk | Answer |
|---|---|
| **Nobody can use this until employees are in Axiom with sign-ins.** That move is still open | It is the first thing to do; nothing here helps without it |
| Without email, people miss what waits for them | Counts in the menu; HR and managers see who is late |
| Four parts drift into one long build | Each is released and used before the next goes live |
| Desks become a back door to records | BR-2 and AC-B4 |

## 16. Open Questions
Each has a default, so none blocks design.
1. **Which policies do you have today?** Default: HR uploads them as PDFs.
2. **Which letters do people ask for most?** Default: proof of employment and proof of address.
3. **Which desks?** Default: HR, IT and Admin.
4. **Is there an asset sheet?** Default: we read a common layout, and check it with your real file before release 17.
5. **How long are closed questions kept?** Default: 24 months.
6. **May managers open reports?** Default: no, only HR and Company Admin.

**To collect meanwhile, for payroll** (nothing here waits for it): the chartered accountant and the labour lawyer who will sign off; the states you have people in; what runs payroll today, with one month of its output; whether we calculate payroll or connect to a partner first.

## 17. Definition of Done
Every acceptance criterion verified and recorded in TESTS.md. Security and code review in REVIEW.md. Each release needs the owner's OK.
