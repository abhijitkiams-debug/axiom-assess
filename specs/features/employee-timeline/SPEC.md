# FEATURE SPECIFICATION

Status: Approved
<!-- Approved by the owner on 2027-01-02, with the defaults in its open questions. The release still needs the owner's OK. Written 2027-01-02 from the owner's words of 2027-01-01: "employee details should show their document and if any promotional doc, offer letters, probation completion and also a time trail. Employee can see their details as well". -->

Parent: [docs/HRMS_PRD.md](../../../docs/HRMS_PRD.md) (FR-033, FR-036, FR-045, and the record side of promotions in FR-074). Builds on [hrms-foundation](../hrms-foundation/SPEC.md), [offer-and-join](../offer-and-join/SPEC.md), [time-and-exit](../time-and-exit/SPEC.md) and [run-the-day](../run-the-day/SPEC.md).

## 1. Feature Name
The employee timeline: everything that happened to a person here, and every document, in one place. For HR, and for the person.

## 2. Problem
Axiom already holds most of it, but scattered. This is what was found in the code on 2027-01-02:

| | HR sees it | The person sees it |
|---|---|---|
| Offer and appointment letter, joining documents | In one card on the record | On My record |
| Letter confirming probation | In the Probation card | On My documents, once released |
| Letters on request | In the Letters card | On My documents, once released |
| Leaving letters | On the exit's own page | On My documents, once released |
| Papers from a field mandate | In a card of their own | On My documents |
| When probation ends, and how it went | In the Probation card | **Nowhere** |
| Moves: job, grade, team, place, manager | In History, without the letters, probation or exits | **Nowhere.** Only today's work |
| Promotion | **Nowhere.** It looks like any other change | **Nowhere** |
| Promotion letter | **Doesn't exist** | **Doesn't exist** |
| Documents from before Axiom | **No place for them**, except as a "letter" with a number of this year | **Nowhere** |

The last row matters most at the start. Your people come in from a spreadsheet, so none of them has an offer letter in Axiom.

## 3. User Stories
- As an employee, I want to see my time here and open any letter I was given, without asking HR.
- As HR, I want one list of a person's documents, so I can see at once what is missing.
- As HR, I want to record a promotion as a promotion, with its letter.
- As HR, I want to add the signed offer letter of someone who joined years ago.

## 4. What is decided here
- **D1. The timeline is read, never written.** It is put together from what Axiom already records. Nobody keeps it up, and it can't disagree with the record.
- **D2. One list of documents** takes the place of today's separate cards. Nothing moves in storage.
- **D3. A promotion is a change that HR calls a promotion.** Axiom never guesses it from a higher grade.
- **D4. The person sees facts, not remarks.** What happened and when; never why HR did it, nor what their manager said.

## 5. Scope

### In scope
Section 6.

### Out of scope
- **Pay.** No pay history and no pay field for a promotion. It comes with payroll.
- **Who should be promoted**, ratings, succession. That is goals and reviews.
- **Signing a promotion letter in Axiom.** It is given, like the letter that confirms probation. Offers and appointments are signed as today.
- **Managers seeing documents.** As today, they don't (offer-and-join FR-B13).
- **People who left signing in.** It comes with payslips. HR still sees their whole timeline.
- **Employees adding documents themselves**, apart from the joining and mandate papers they are asked for today.
- **Email or WhatsApp** when a letter is released. On hold.
- **Creating people by chat.** Its own spec, after this one.

## 6. Functional Requirements

### A. The timeline
- **FR-A1** The employee record has a Timeline, newest first. It takes the place of History.
- **FR-A2** It shows, each with its day:
  - offer accepted, and appointment letter signed
  - joined, and joined again
  - probation: set, extended, confirmed, or ended
  - promoted, from what to what
  - every other change of job, grade, department, place, legal entity, kind of employment, manager or cost centre
  - a letter released, beside what it is about where there is something (a promotion and its letter are one entry)
  - notice, and the last day
- **FR-A3** An entry with a document opens it from there.
- **FR-A4** HR also sees what History shows today: why, who recorded it, what is planned, what was corrected, and the button to correct it. Nothing is lost.
- **FR-A5** The person sees the same timeline on My record, without reasons, names of who recorded it, plans, corrections, or the manager's view on probation.
- **FR-A6** The person sees when their probation ends, from the day it is set, and that they are confirmed once HR has decided.
- **FR-A7** A filter for HR: Everything, Work, Letters. The person gets everything; theirs is short.
- **FR-A8** For someone brought in from another system, it says from which day their past is known, as History does today.

### B. Documents
- **FR-B1** One Documents card on the record, grouped: Offer and joining, Probation, Promotions, Letters, Leaving, Mandate papers, Older documents. An empty group isn't shown.
- **FR-B2** Each document shows its name, its day, its number if it has one, and for HR whether the person can see it.
- **FR-B3** HR releases, removes a draft, and makes a new letter from this card, as today. Decisions about probation and exits stay where they are.
- **FR-B4** The person finds all of theirs under My documents, in the same groups. My record links there.
- **FR-B5** HR sees what is missing for someone who works here: an offer letter, an appointment letter, and a confirmation letter if they were confirmed. It is a quiet line, not a warning. An agency's people are left out, since their letters come from the agency.

### C. Promotions
- **FR-C1** When HR changes someone's grade or designation, they can tick "This is a promotion".
- **FR-C2** HR can also tick or untick it later on a change that is already there, so older promotions can be marked.
- **FR-C3** A new kind of letter template, Promotion, with the blanks that letters have today and: old and new designation, old and new grade, and the day it starts. A plain starter text comes with it.
- **FR-C4** From a promotion, HR makes its letter, reads it and releases it. It can be made before the day it starts.
- **FR-C5** If the promotion is corrected or undone before its letter is released, the letter can't be released as it is. HR makes it again or removes it.

### D. Older documents
- **FR-D1** HR adds a document to a record: what it is (offer letter, appointment letter, probation confirmed, promotion, other), its day, and the file. For "other", a name too.
- **FR-D2** PDF, JPG or PNG, up to 5 MB, checked and sealed like every other document.
- **FR-D3** It gets no letter number, since Axiom didn't issue it.
- **FR-D4** HR chooses whether the person can see it. Until HR says yes, only HR does.
- **FR-D5** HR can take an added document off the record again, with a reason, even after the person could see it: the wrong person's letter must be able to go. The log keeps its name, its day and the reason, not the file.

## 7. Business Rules
- **BR-1** A person sees only their own. HR sees only people they manage, and never manage their own record. A manager sees no timeline and no documents.
- **BR-2** Every document opened is written in the log first, as today.
- **BR-3** A planned change is never shown to the person before its day. A letter that HR releases early does show; releasing it is how HR tells them. The form says so.
- **BR-4** If probation ended with the company ending the employment, the person sees their last day once it is confirmed, and no other wording.
- **BR-5** A resignation that was taken back, and an exit that was cancelled, are not on the person's timeline. HR sees them.
- **BR-6** Documents about harassment cases, and the help desk's questions, never appear here.
- **BR-7** A letter that Axiom made and HR released can't be taken back, as today. Only an added document can (FR-D5).

## 8. User Journeys
1. **Employee.** Opens My record. Sees: joined 3 March 2025, confirmed 1 September 2025, promoted to Team lead on 1 January 2027. Opens the promotion letter from there.
2. **HR promotes someone.** Make a change, new designation, "This is a promotion", save. "Make the letter", read it, release it.
3. **HR fills in the past.** Opens the record of someone who joined in 2021. Documents says the offer letter is missing. Adds the scan with its day, and lets the person see it.

## 9. Edge Cases
- Joined twice: both times are in one timeline, with the gap shown.
- Two changes on one day, saved together: one entry. Saved apart: two.
- A promotion that moves only the grade, or only the designation: the letter leaves out the other line, never an empty blank.
- A document dated before the person joined (an offer letter usually is) is fine. One dated in the future is refused.
- The same file added twice for one person: refused, and says which one it is.
- A wrong, empty or broken file, or one that is too large: refused, and nothing is kept.
- Two people in HR change the same record at once: the second is asked to reload, as today.
- Nothing to show yet: the timeline says "Your time here starts on" and the day.
- A joining document that was cleared away: not listed.

## 10. Data
- On a change: whether it is a promotion.
- On an employee's file: what it is, its day, whether it was added or made by Axiom, and for a promotion letter the change it belongs to. The file type may now be a picture too.
- One new purpose for letter templates.
- No new table, and no stored timeline (D1). A reviewed migration that only adds, under the company lock like every table.

## 11. Pages and Actions
- Changed: the employee record, My record, My documents, letter templates in Settings, the change form.
- New actions: add a document, let the person see it, take it off, mark a promotion, make a promotion letter.
- Files go through the two addresses that exist, with the same checks.

## 12. Acceptance Criteria
- **AC-1** For a made-up person with an offer, an appointment, a probation extended and confirmed, a promotion, a move and an exit, HR's timeline shows every one of them once, in order.
- **AC-2** The same person sees theirs without any reason, recorder, plan, correction or manager's view. A test searches the page for each.
- **AC-3** Everything HR could see and do in History, Letters, Letters and documents, and the letters of Probation and Exits before, they still can.
- **AC-4** A planned promotion is not on the person's page the day before, and is on its day.
- **AC-5** A promotion letter has the right old and new values, and can't be released once the change was corrected or undone.
- **AC-6** An added document: only HR sees it, then the person too, then nobody after it was taken off. By its address as well.
- **AC-7** Each wrong file of section 9 is refused and leaves nothing behind.
- **AC-8** A manager, another employee, HR for another place, and the other company get nothing of it, by page, by address or by action.
- **AC-9** What is missing is right for: someone hired through Axiom, someone brought in from a spreadsheet, and an agency's person.
- **AC-10** Every page works at 375 px and by keyboard alone, with loading, empty, error and success states.
- **AC-11** All existing tests pass, and the release before this one runs on the new database.

## 13. Non-Functional Requirements
- **Speed:** the record opens within 1 second for someone with 10 years of changes and 100 documents.
- **Accessibility:** WCAG 2.2 AA.
- **Security:** a review before release, since people will see more about themselves and HR can add files.
- **Packages:** none new.

## 14. Risks

| Risk | Answer |
|---|---|
| People see something HR never told them, such as an extended probation | D4, BR-3 to BR-5, and AC-2. The first look is yours, with made-up people |
| HR adds the wrong person's letter | Only HR sees it at first; it can be taken off at any time (FR-D5) |
| Adding old documents one by one is slow for many people | Begin with what is asked for. If it hurts, adding many at once is the next step |
| Live Axiom has no employees yet | It can be built and tested now, and is ready on the day they are brought in |

## 15. Open Questions
Each has a default, so none blocks the design.
1. **May people see that their probation was extended?** Default: yes, the new day, without the reason.
2. **May people see who their earlier managers were?** Default: yes. They know already.
3. **Should a promotion letter say the new pay?** Default: not in Axiom yet. If yours must, upload your own letter; it is sealed like the others.
4. **Do you have a promotion letter you use today?** Default: a plain starter text, which you change in Settings.
5. **May a manager see their team's timeline without documents?** Default: no.

## 16. Order
Ahead of training and desks (release 27). One release, number 31. After it: creating jobs, employees and drives by chat.

## 17. Definition of Done
Every acceptance criterion verified and recorded in TESTS.md. Security and code review in REVIEW.md. The release needs the owner's OK.
