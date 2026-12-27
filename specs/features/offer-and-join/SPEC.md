# FEATURE SPECIFICATION (two shippable parts)

Status: Approved
<!-- Approved by the owner on 2026-12-26, with the defaults in section 15. -->

Parent: [docs/HRMS_PRD.md](../../../docs/HRMS_PRD.md), Release 1, Offer and join (FR-031 to FR-035, FR-037). Builds on [hrms-foundation](../hrms-foundation/SPEC.md).

## 1. Feature Name
Offer and join: from Selected to employee, with nothing retyped.

## 2. Problem
Axiom's hiring ends at "Selected". The offer, the acceptance, the documents and the joining checklist happen elsewhere, and then HR types the same person in again as an employee. That is slow, it introduces mistakes, and nobody can see who is really joining next Monday.

**Part A** makes and answers the offer. **Part B** gets the person ready and turns them into an employee. Part A is useful alone and goes live first.

## 3. User Stories
- As HR, I want to make an offer to a selected candidate, so that what we already know is filled in.
- As an approver, I want to see the terms and letter before they go out, so that no wrong offer is sent.
- As a candidate, I want to read, accept or decline my offer in one place, so that I know where I stand.
- As a joiner, I want to send my details and documents before day one, so that day one is not paperwork.
- As a task owner, I want to see what I must have ready, and by when.
- As HR, I want one button on the joining day that creates the employee record, so that nothing is typed twice.

## 4. Scope

### In scope
**Part A: Offer**
- Offer for a candidate Selected in a drive, or for someone hired outside a drive.
- Terms, an uploaded letter, one approval, expiry, revision, withdrawal.
- The candidate reads and answers it after signing in.

**Part B: Join**
- Joiner's details and documents, checked by HR.
- Background-check status and hold.
- Joining checklist with owners and due dates.
- Joined, did not join, or new date. "Joined" creates the employee record.
- Appointment letter, with the person's acknowledgement.

### Out of scope
- **Salary as figures**, breakup templates and the 50% wage test (FR-030). They belong with payroll, which needs a lawyer's and an accountant's sign-off first. The salary is in the letter only (D1).
- **Bank, PAN, tax choice, past income and nominees** (rest of FR-032). Payroll is the first thing to use them. We don't collect what nothing uses.
- Probation decisions (FR-036). Next after this, with notice and exit, because "end" is an exit.
- Aadhaar e-sign or any signing service. The owner wants it later; it gets its own spec once a provider is chosen (2026-12-26).
- Emails, WhatsApp, calendar invites. Nothing is sent; HR tells the person.
- Openings, a careers page, applications, referrals. They are the next spec: they bring more people in, while this one finishes with those already here.
- Seat and budget approval, longer approval chains.
- Ordering a background check. We record its result.

## 5. Decisions

**From the owner**
- Email and calendar work is on hold (2026-12-24). So nothing here depends on sending anything.

**Proposed, to approve with this spec**

| # | Decision | Why |
|---|---|---|
| D1 | HR makes the letter from a template or uploads a PDF. Salary typed for a template is encrypted with that offer and printed in the letter. It is never in lists, exports, logs or employee records, and nothing is worked out from it. *(Owner, 2026-12-26)* | Less work per offer. No pay data to get wrong yet. |
| D2 | One other person approves each offer before the candidate sees it. | Catches mistakes with one tap. Longer chains can come when someone needs one. |
| D3 | The candidate signs in Axiom: they sign in, draw or type a signature, type their full name and enter their password. We keep the time, a fingerprint of the exact PDF, and a signed copy with the signature on its last page. *(Owner, 2026-12-26)* | No outside service or fee. **Your lawyer should confirm this is enough.** If not, HR uploads the signed copy (FR-A9). |
| D4 | The employee record is created on the day HR marks "Joined", not on acceptance. | Someone who never turns up leaves no employee, no used number and nothing for payroll to skip. |
| D5 | Someone hired outside a drive gets the same candidate sign-in as everyone else. | One way in. No public links to letters or ID documents. |
| D6 | Only Company Admin, and HR users allowed to see employees there, can open offers and joiners. | Letters show salary. The rule already exists; HR who only run tests see just the offer's status. |

**Alternatives rejected**
- *A private link instead of signing in.* Easier for the candidate, but anyone who gets the link sees a salary and could accept.
- *Creating the employee at acceptance with a future joining date.* The record supports it, but employees are never deleted, so every no-show would stay for good.

## 6. Functional Requirements

### Part A: Offer
- **FR-A1** From a drive's Selected list or a candidate's page, HR starts an offer. Name, email, phone, role and drive are filled in from what is there.
- **FR-A2** HR can add someone hired outside a drive: name, email or login ID, phone. They get a candidate sign-in, or their existing one is used.
- **FR-A3** An offer holds: job title, legal entity, location, department, grade, designation, cost centre, manager, employment type, joining date, last day to answer, and the letter (PDF, up to 5 MB). Choices come from Structure. Legal entity, location, employment type, joining date, last day to answer and letter are required to submit.
- **FR-A3a** The letter is an uploaded PDF, or made from a template. Terms fill themselves in; anything else the template asks for, such as salary, HR types. Changing a term makes the letter again, so the two never disagree. HR and the approver can open it before it is sent.
- **FR-A3b** Company Admin, or HR who see all employees, keep the letter templates: add, change, retire. Changing a template never changes a letter already approved.
- **FR-A4** HR submits it to an approver. The approver approves, or sends it back with a reason.
- **FR-A5** An approved offer shows on the candidate's home page: terms, letter, last day to answer. HR gets a message to copy, with the sign-in address and no salary.
- **FR-A6** The candidate signs and accepts (D3) and can download the signed copy, or declines with a reason from a short list and an optional note.
- **FR-A7** An unanswered offer expires at the end of its last day, in the company's time zone. HR can extend it.
- **FR-A8** Changing the letter or any term makes a new version, which needs approval again. The old version stays in history and can no longer be accepted.
- **FR-A9** HR can record an acceptance made on paper, with the signed copy and a reason. It is marked as such for good.
- **FR-A10** HR can withdraw an offer with a reason, before or after acceptance, until the person has joined.
- **FR-A11** An Offers page lists offers by state (draft, waiting for approval, sent, accepted, declined, expired, withdrawn) with counts, search and filters.
- **FR-A12** The drive shows how many Selected people have an offer, accepted, declined and joined.

### Part B: Join
- **FR-B1** After accepting, the person sees "Before you join": personal email, phone, date of birth, address, emergency contact, and the documents asked for. They can save and return.
- **FR-B2** Company Admin or HR with full access keeps the list of documents to ask for, each required or optional, by employment type. It starts with: photo ID, address proof, highest qualification, last employer's relieving letter (optional).
- **FR-B3** Documents are PDF, JPG or PNG, up to 5 MB each and 15 per person. HR marks each one accepted, or asks again with a reason.
- **FR-B4** Background check: not needed, in progress, clear or concern, with a note. HR can put joining on hold. "Joined" is blocked until the hold is lifted.
- **FR-B5** A checklist starts from a template: task, owner, days before or after joining. Owners are HR, the manager, or a named person. Tasks can be added, changed or removed for one person.
- **FR-B6** Owners with a sign-in see and tick their own tasks under "My tasks": the joiner's name, role, location, date and the task. Nothing else about the person. HR can tick any task.
- **FR-B7** A Joining page shows who is due this week and later, what is missing for each, and what is late.
- **FR-B8** HR can move the joining date with a reason. Task dates move with it. This is kept beside the accepted offer and needs no new version; any other change of terms does.
- **FR-B9** On or after the joining date, HR presses **Joined**, gives an employee number and work email, and the record is created: terms, personal details, manager, joining date and link to the candidate. All of it saves, or none.
- **FR-B10** Someone who worked here before is matched by HR to their old record, which reopens with a new period instead of a second record.
- **FR-B11** HR can record "Did not join" with a reason. No employee record is made.
- **FR-B12** Joined people get an appointment letter, from a template or uploaded, and sign it the same way. HR sees who has none yet.
- **FR-B13** Letters and documents stay with the person: on their employee record for HR, and on My record for them. Managers don't see them.
- **FR-B14** Giving the new employee a sign-in uses the page that exists today. It is offered as the next step after "Joined".

## 7. Business Rules
- **BR-1** Nobody approves an offer they prepared or changed, or one made to themselves.
- **BR-2** One live offer per person at a time.
- **BR-3** Nobody becomes an employee through this path without an accepted offer or a recorded paper acceptance. Adding or importing employees directly stays as it is.
- **BR-4** An accepted version is never edited or replaced. New terms mean a new version, accepted again.
- **BR-5** While an offer is live, the candidate cannot be deleted and their Selected result cannot be undone.
- **BR-6** HR limited to some legal entities or locations can make, see and approve offers only there.
- **BR-7** Opening a letter or document is logged with who, whose and when.
- **BR-8** Documents of someone who declined, was withdrawn or did not join are deleted 30 days later. The offer itself is kept 12 months, then deleted.
- **BR-9** The last day to answer cannot be after the joining date.
- **BR-10** College Admins, Interviewers and Viewers see nothing of offers or joining, apart from tasks they own.

## 8. User Journeys
1. **Offer.** HR opens the drive → Selected → **Make offer** on Priya → picks designation, manager and date → uploads the letter → submits. Arun approves. HR copies the message and sends it their own way.
2. **Answer.** Priya signs in → sees the offer first, above her tests → reads the letter → types her name and password → **Accept**.
3. **Before day one.** She adds her address and uploads three documents. HR asks again for one that is blurred. IT sees "Laptop for Priya Nair, Bengaluru, by 9 January" and ticks it.
4. **Day one.** HR opens Joining → Priya → **Joined** → enters the employee number → her record exists, with her tests and scorecards attached. HR gives her a sign-in.
5. **No-show.** Rahul doesn't come. HR records "Did not join". The employee list never knew him.

## 9. Edge Cases
- The offer is accepted at the moment HR withdraws or revises it: one wins, and the other person is told.
- Accept pressed twice, or in two tabs: accepted once.
- The candidate has the old version open when a new one is approved: they are shown the new one, and nothing is accepted.
- The candidate still has a one-time password from HR: they must set their own before they can accept.
- The chosen department or manager is retired or leaves before the joining date: Joining shows it, and "Joined" asks for a new choice.
- The person's email already belongs to another account: HR is told whose kind of account it is, and picks.
- The employee number or work email is taken: refused with the reason, nothing saved.
- A person selected in two drives: the second offer is refused, with a link to the first.
- A file that is not what its name says, is damaged, or holds a script: refused.
- The only possible approver prepared the offer: HR is told a second approver is needed, before they fill anything in.
- A connection lost during upload: the earlier file, if any, stays.
- The joining date passes with nothing recorded: listed as late, never assumed joined.
- A person is taking a test when an offer arrives: the test is not interrupted.

## 10. Data Requirements
Shape only; DESIGN.md settles the detail. All additive, in one migration per part.
- **Part A:** Offer (person, state, live version), OfferVersion (terms, letter, who prepared and approved, answer), PersonFile (sealed file, kind, fingerprint).
- **Part B:** Joining (dates, check, hold, outcome), JoiningTask, templates for tasks and documents.
- Every table carries its company, the lock and link checks, like all others. Files are encrypted before they are stored.

## 11. API Requirements
Server actions, as in the console today. One download route for letters and documents, which checks access and logs each time. Outside someone's access: "not found". Inputs are checked on the server.

## 12. Acceptance Criteria

### Part A
- **AC-A1** An offer made from a Selected candidate needs no name, email, phone or role typed.
- **AC-A2** The candidate cannot see an offer, or tell that one exists, before it is approved.
- **AC-A3** The preparer cannot approve, by page or by direct request.
- **AC-A4** Accepting stores the version, the time and the fingerprint. The stored letter still matches that fingerprint.
- **AC-A5** An expired, withdrawn or replaced version cannot be accepted, including from a page opened earlier.
- **AC-A6** Accept and withdraw at the same moment leave exactly one result.
- **AC-A7** For each role, a test confirms what can be seen and done, including HR limited to one location, on pages, counts, search and downloads.
- **AC-A8** The salary letter's bytes are not readable in the database.
- **AC-A10** A letter made from a template shows that offer's terms and typed values, with nothing left blank. The salary is not readable in the database, and is in no list, export or log.
- **AC-A11** The signed copy holds the approved letter unchanged, plus the signature, name, time and fingerprint. Signing works with a finger, a mouse, or the keyboard alone.
- **AC-A9** All existing tests pass, and students without an offer see their home page exactly as before.

### Part B
- **AC-B1** "Joined" creates the employee with every term and personal detail equal to the accepted offer and the joiner's own entries. Fields retyped: none beyond employee number and work email.
- **AC-B2** If any part of "Joined" fails, no employee, period or change is left behind.
- **AC-B3** "Did not join" leaves no employee record and uses up no employee number.
- **AC-B4** A task owner sees only the five facts in FR-B6, and only for their tasks.
- **AC-B5** A rehire reopens the old record, and history before it is unchanged.
- **AC-B6** A hold blocks "Joined", by page and by direct request.
- **AC-B7** Documents past BR-8's limit are gone, and those of employees are not.
- **AC-B8** Every open of a letter or document writes one log entry; if it cannot be written, nothing is shown.

### Both
- **AC-1** Every new page, action and download is in the two-company test. None returns or changes the other company's data.
- **AC-2** Every page works at 375 px wide and by keyboard alone, with loading, empty, error and success states.

## 13. Non-Functional Requirements
- **Speed:** lists of 1,000 offers or joiners open in under 2 seconds. The test room is no slower: the load test runs again before Part A goes live.
- **Security:** a security review before each part goes live, recorded in docs/SECURITY_REVIEW.md.
- **Privacy:** only the details and documents listed here. The page says why each document is asked for and when it is deleted.
- **Accessibility:** WCAG 2.2 AA.
- **Packages:** one new, to write PDFs (`@cantoo/pdf-lib`, MIT). *(Owner, 2026-12-26)*

## 14. Dependencies and Risks

| Risk | Answer |
|---|---|
| ID documents and salary letters are the most sensitive things Axiom has held | Encrypted, access off by default, every open logged, deleted on a schedule, reviewed before release |
| An in-app acceptance is challenged later | Your lawyer confirms D3 first; the signed-copy path exists from day one |
| Files make the database and backups grow | Size limits here; measured in design. A thousand joiners with four 1 MB files is about 4 GB |
| Without email, candidates don't notice the offer | HR gets a ready message to send. Email can be added later without changing this |
| Structure is empty until your people are moved in | Offers need at least one legal entity and one location. HR can add them by hand first |
| Few people can approve | At least two people with access are needed; the page says so before HR starts |

## 15. Open Questions
Each has a default, so none blocks design.
1. **May the salary stay inside the uploaded letter for now?** Default: yes (D1). If you want Axiom to work out the breakup, that part waits for your accountant.
2. **Who approves offers?** Default: anyone with access who did not prepare it (D2).
3. **Is typed name plus password enough to accept?** Default: yes, after your lawyer confirms. Until then, upload signed copies.
4. **Which documents do you ask joiners for today?** Default: the four in FR-B2. You can change the list yourself later.

## 16. Definition of Done
Every acceptance criterion verified and recorded in TESTS.md. Security and code review recorded in REVIEW.md. Part A live before Part B goes live. Each release needs the owner's OK.
