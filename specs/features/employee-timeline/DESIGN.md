# DESIGN: The employee timeline

Status: Approved (owner, 2027-01-02)
Spec: [SPEC.md](SPEC.md) (approved 2027-01-02). Plan: [PLAN.md](PLAN.md). Tasks: [TASKS.md](TASKS.md).

## 1. The idea
**Axiom already knows the story. This tells it.**

One function reads the dated changes, periods, probation, exits, offers and letters of a person and puts them in order. It is asked for HR's version or the person's. The person's version is made without the remarks, so there is nothing on their page to hide. Nothing new is written down, except three things Axiom has no place for today: that a change is a promotion, a promotion letter, and a document from before Axiom.

## 2. What to know before you approve
These came up while reading the code.

| | What | Why |
|---|---|---|
| 1 | **HR who look at their own record in the console see the person's version** | Today they see why each change was made, and by whom. The spec says a person sees facts, not remarks; that holds for HR too |
| 2 | **When probation ends is shown with "Joined"**, and an extension is an entry of its own | Axiom sets most probations by itself and keeps no day for it. Extensions are only in the log, which is never cleared, so they are read from there, as an exit's history is today |
| 3 | **Papers from a mandate keep their own card**, right under Documents. Documents names the accepted ones and opens them | That card is a working form: agreeing, sending, asking again. Folding it in would hide that work |
| 4 | **Leaving letters are listed here, but released on the exit's page** | They go out together, once what they wait for is done. A second button here would go around that |
| 5 | **In a promotion letter, a line that needs something the person doesn't have is left out** | A promotion may move only the grade. Every other kind of letter is refused when something is missing, and stays so |
| 6 | **A promotion is marked for a day, not for one field.** Job and grade that change on the same day are one promotion with one letter | That is how people think of it |
| 7 | **Correcting a promotion keeps it a promotion.** Undoing one takes the mark with it | The correction is of the value or the day, not of what it was |
| 8 | **The mark isn't in the spreadsheet you can export.** Brought in again elsewhere, a promotion is a plain change | It can be added when somebody moves their data |

## 3. Every wording

**Timeline, as the person sees it**

| What happened | Title | Under it |
|---|---|---|
| Offer accepted | Offer accepted | Offer letter |
| Appointment signed | Appointment letter signed | Appointment letter |
| First day | Joined as Field officer | Team, place, manager and the rest of what they joined with. "Probation until 1 September 2026" |
| Came back | Joined again as … | The same |
| Brought in from elsewhere | Known here from 1 January 2027 | What was known. HR also reads "Before that: not known here" |
| Probation longer | Probation extended to 1 December 2026 | |
| Probation over | Probation confirmed | The letter, once released |
| Promotion | Promoted to Team lead | "Before: Field officer", and the grade the same way. The letter, once released |
| Probation ended (HR only) | Probation ended, they are leaving | Why |
| Resigned, taken back, exit cancelled (HR only) | Resigned / Resignation taken back / Exit cancelled | |
| Any other change | Moved to Pune / New manager: Meera Rao / the field's name and its value | "Before: …" |
| A letter about nothing above | Its name | The letter |
| Notice | Notice given | |
| Last day | Last day | Leaving letters, once released |

A promotion to a grade alone: "Promoted to grade B2". Changes saved together are one entry, its title from the first of job, place, manager, and the others under it. Saved apart, they are two, as in the spec. Only a promotion's job and grade are always one entry (row 6).

HR reads the same, and under it: why, who recorded it and when it is only planned, "Corrected since" or "Taken back", with Correct and Undo where they work today.

**Nothing yet:** "Your time here starts on 4 January 2027."

**Missing documents (HR):** "Not here yet: offer letter, appointment letter." with "Add a document".

**Promotion tick, on the change form:** "This is a promotion". Under it: "They see it as a promotion on their timeline, from the day it starts."

**Letter made before the day:** "They don't see this promotion before 1 February. If you release the letter now, it tells them."

**Adding a document:** "For letters and papers from before Axiom, or from elsewhere." Then: What it is, Its day, Name (for "Something else"), the file, "They can see it". Off to begin with.

**Taking one off:** "Take this document off Rahul's record? The file is deleted. This can't be undone." with Why.

**Starter for a promotion letter**
```
# Promotion

{{today}}

Dear {{name}},

We are pleased to promote you from {{promotion date}}.

Your new designation: {{new designation}}
Until then: {{old designation}}

Your new grade: {{new grade}}
Until then: {{old grade}}

Thank you for your work.

For {{legal entity}}
```

## 4. How the timeline is made
`storyOf(employeeId, today, version)` in `src/lib/people/story.ts`. `version` is `"hr"` or `"own"`. Who may ask for which is decided before, by the page.

| From | Gives | The person doesn't get |
|---|---|---|
| `historyOf` (dated changes) | Changes and promotions | Reason, recorder, planned, corrected, undone |
| `EmploymentPeriod` | Joined, joined again, notice, last day | Why they left. Notice and last day only when the period is over, or the exit is confirmed, as on the Leaving page |
| `Probation` and its entries in the log | Until when, extended, confirmed | Manager's view, every reason, "ended by the company", a decision not yet made |
| `Exit` | HR: asked, withdrawn, cancelled | All of it |
| `filesOf` (offers and joining) | Offer accepted, appointment signed | |
| `EmployeeFile`, released | The letter, beside what it is about | Drafts |

- **A letter finds its place by rule:** one that confirms probation goes to the confirmation of that time here; a promotion letter to the promotion of its day; a leaving letter to the last day of its exit. Everything else, and a letter whose entry the reader doesn't get, stands alone on the day it was released or is dated.
- **Same day:** the order is offer, appointment, joined, probation, promotion, change, letter, notice, last day.
- **Days** are the company's own time zone.
- **Filter for HR:** `?show=work` leaves out entries that are only a letter; `?show=letters` keeps entries with one.
- **The person's version is built, not trimmed.** Its type has no field for a reason, a recorder or a plan, so a page can't show one by mistake.

## 5. Documents
`documentsOf(employeeId, version)` in `src/lib/people/documents.ts` joins what `filesOf` and `lettersOf` give today, in the groups of FR-B1, and says for each: name, day, number, its address, and for HR whether the person sees it and what can be done.

**Missing** (HR, FR-B5): only for somebody who works here today and isn't on an agency's payroll. An offer and an appointment letter count when they belong to this time here: made through Axiom for it, or added and dated after the last time here ended. A confirmation letter is missed only after they were confirmed.

**Opening** stays with the two addresses of today and their checks. `/api/employee-files/[id]` now gives the file's real type, since an added one may be a picture. It is still a download, never shown inside Axiom.

## 6. Promotions
- **On a change:** `changeValues` takes `promotion`. It is refused unless the grade or the designation really changes, and it marks those rows only.
- **Later:** `markPromotion(actor, id, version, day, yes)` marks or clears the grade and designation rows that count on that day. It takes the record's version like every save, and is logged.
- **Correct:** the new row keeps the mark of the one it corrects.
- **The letter** is `makeLetterFor` with purpose `PROMOTION` and the day. Its values are read for the day it starts and the day before. It is refused for somebody who doesn't work here, for an agency's person, and for a template that would say neither the new job nor the new grade.
- **Release** asks again, as for letters today: the promotion must still be there and say the same (`madeFrom`), or the letter stays where it is.

## 7. Older documents
- **Never listed here:** harassment cases and help desk questions (BR-6), and a joining document that was cleared away.
- **Adding** goes through `POST /api/employee-files` with `what`, `day`, `name`, `seen` and the file. PDF, JPG or PNG, 5 MB, its type read from what it holds, a PDF opened once to see that it is whole. Sealed for its own row. No letter number.
- **Refused:** a day in the future or before 1950; the same file for the same person again, naming the one that is there; more than 100 letters and documents a person.
- **The person sees it** from the moment HR says so, with the release of today. That can't be taken back, but the document can be taken off. A letter Axiom made and HR released can't be (BR-7).
- **Taking off** deletes the row and the file, for added ones only, and writes name, day and why to the log in the same save.
- Somebody who left, or is on an agency's payroll, can have documents added too. They only can't get a letter of ours.

## 8. Data: migration `9p_story`
Adds only. No row of today changes.

| Table | New | Rule in the database |
|---|---|---|
| `EmploymentChange` | `promotion`, no by default | Only on grade and designation. What was said still can't be rewritten: the guard of today stays and doesn't cover this mark |
| `EmployeeFile` | `added`, no by default; `datedOn`; `promotedOn` | Added ones have a day and no number. `OFFER`, `APPOINTMENT` and `OTHER` are always added. A promotion letter made here has the day of its promotion. Only an added file may be a picture. The same file once per person, among added ones |
| `LetterTemplate` | purpose `PROMOTION` | |

- No new table, so the company lock of today covers all of it.
- **Way back:** redeploy release 30. It runs on the new database; it doesn't show promotions or added documents, and gives an added picture the wrong file type. `undo.sql` refuses once there is a promotion, a promotion template, or an added document.

## 9. Screens
Existing components and tokens only. No new page.

**Employee record (HR)**
```
Rahul Sharma  [Active]                     Leave  Edit details  Start an exit  Make a change
E-014 · Team lead · Pune

Work                          Timeline            Everything | Work | Letters
  As of [date]                  1 Jan 2027  Promoted to Team lead
  Legal entity  ...                         Before: Field officer
  Designation   ...                         Good year · by Hema      Correct
                                            Make the letter
                                1 Sep 2025  Probation confirmed
                                            Confirmation letter
                                3 Mar 2025  Joined as Field officer

Documents                                         Make a letter   Add a document
  Not here yet: appointment letter
  Offer and joining    Offer letter        12 Feb 2025   They see it   Open
  Probation            Confirmation letter  1 Sep 2025   They see it   Open
Mandate papers (as today)
Sign-in, Hiring, Probation, Exits, Items (as today, without their lists of letters)
```
- **My record:** Work, then Timeline, then the rest. "Letters and documents" becomes one line, "All your documents", to My documents.
- **My documents:** what waits to be accepted first, then theirs in groups, then policies. "Ask for a letter" stays.
- The timeline is an ordered list with real dates; a promotion is told by its words, never by colour alone.
- At 375 px the day stands above its entry, and a document's state under its name.
- **Errors:** every refusal is said beside the form, which keeps what was typed. A file has to be chosen again, as in every browser.

## 10. Who may do what

| | HR who manage them | The person | Manager | HR for elsewhere, others |
|---|---|---|---|---|
| Timeline | HR's version | Own version | No | No |
| Documents | All, drafts too | What they may see | No | No |
| Mark a promotion, make a letter, add, take off | Yes, never on their own record | No | No | No |

Every write asks `theirs` or `mine` again on the server, as the actions beside it do. Reading needs no new right.

## 11. What could go wrong

| Risk | What stops it |
|---|---|
| A remark reaches the person | The own version has no field for it, and a test searches their pages for every remark planted in the data |
| A plan reaches the person | Planned changes aren't read for them. Tested the day before and on the day |
| The wrong person's letter | Unseen at first; HR takes it off; the log says who did what |
| A harmful file | Type read from its bytes, PDF opened in a worker, always a download, `nosniff`, no script allowed |
| The record gets slow | Everything is read by person, on keys that exist. Measured with 10 years of changes and 100 documents |
| HR loses something they had | AC-3: a list of everything on today's cards, checked one by one |

## 12. Alternatives not taken
- **A table of events.** It would have to be written at every place something happens, and filled in for the past. One missed place and the story is wrong.
- **A promotion guessed from a higher grade.** Grades have no order in Axiom, and a correction would look like a promotion.
- **All files in one new table.** Cleaner, but it moves sealed files that are bound to their rows, for no gain anyone would see.
- **HR types milestones by hand.** Somebody has to keep it up, and there is to be no HR team.
