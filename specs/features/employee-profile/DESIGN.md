# DESIGN: the employee's full profile (release 36)

Status: Approved by the owner, 2027-01-02. Stands on release 35 (apply-page): the profile's shape, its sections and its look.

## 1. What is kept where

Migration `9t_employee_profile`, adding only. Each new table is locked to its company (ADR-007).

| Table | Holds |
|---|---|
| `EmployeeProfile`, new | The About document, in release 35's shape, LinkedIn among its links; where it came from |
| `EmployeeIdentity`, new | The words agreed to and when, or who in HR confirmed it on paper; PAN, sealed, with its fingerprint; Aadhaar's last four, sealed |
| `EmployeePaper`, new | One file, sealed: which paper, issued and expires, waiting, accepted or asked again, why, by whom |
| `EmployeePrivate` | One new column, sealed: the further private details |

**Why not the mandate's tables** (ADR-019): a mandate's paper belongs to an application. Who opens it, when it goes and what a lender's pack holds all follow from that mandate. An employee has none of that, and may never have applied. So employees get their own two tables, and the checks are shared: covering, file cleaning, the fingerprint, the refusal of whole numbers, accept and ask again.

**Nothing is copied.** Somebody hired through a mandate: their papers are read from there and shown here. Only what the mandate never asked for is asked here.

## 2. Papers

- **One list for the company:** PAN, Aadhaar front and back, proof of address, passport, driving licence, police verification, education, relieving and experience letters, and HR's own. Each required, optional or off.
- **Off until the words are there,** as for mandates: nobody is asked before the Company Admin has saved the consent's words and the months after leaving, and switched it on. So release 36 can go live before the lawyer is done, without papers.
- **When joining,** today's list stays. An accepted address proof, qualification or relieving letter counts for the same paper here. A photo ID doesn't count as an Aadhaar: that one may show the whole number.
- **The same PAN** is looked for among employees and mandate people with one fingerprint. HR reads the name only if they may see that person; otherwise that it is in use. The person is told to speak to HR.
- **What is missing** is worked out in one query for the list, not person by person.

## 3. About

- On the joining day, somebody with an application that holds a profile gets a copy. It is theirs from then: changing it changes no application.
- Linked to a candidate later: HR is asked, and only an empty About is filled.
- It is the form of release 35 with every section optional. Two people saving at once: the second is told.

## 4. Pages

| Page | Change |
|---|---|
| Console, an employee | The new look. The seven actions and every card of today stay, in the order of the spec |
| Employee, My record | The same page in the person's version |
| Employee, My documents | The Identity and Education groups, with Send |
| Console, Employees, **Missing papers** | Who owes what, with filters |
| Console, Settings of papers | The list, the words, the months, the switch; the further private details |

- The person's version is **put together on the server from what they may see**, not hidden on the page.
- "As of" a day changes the Work card only, and says so.
- The four lines of time and items are read with the code of their own pages, and only if the reader may open those.

## 5. Who may do what

As in the spec, section 6. On the server:
- Papers and PAN: the person, or HR who looks after them and has Personal papers ticked. Never one's own as HR.
- Accepting: the same, except the person.
- The list, words, months and switch: Company Admin alone.
- Letters that say a salary: also Salary offered, as today.
- Managers, colleagues and the chart get nothing new.

## 6. Keeping and deleting

The hourly clean-up removes identity, papers, About and further private details the set months after the last day. Somebody who comes back before that keeps them. Papers held by a mandate go by its own rule. Switching a paper off deletes nothing.

## 7. Security

The most sensitive data in Axiom, for more people than before. Log line before each opening, sealed files and numbers, no whole Aadhaar anywhere (a test searches every table, file, log and download for a made-up one), limits on tries, files named by us. An entry in docs/SECURITY_REVIEW.md and a security review. **The outside security review** you were advised to have before mandate papers go on is advised before these go on too.

## 8. Risks and the way back

- **The busiest page of HR changes.** Every action is listed before and ticked off after.
- **Speed:** measured with 1,000 employees and all their papers; the page is to stay under half a second on this Mac.
- **Older photo IDs** sent when joining may show a whole Aadhaar. Today's problem, not made by this release. HR can see them listed and ask for a covered one.
- **Going back to release 35:** new tables stay, unused. Nothing in them is deleted on its day meanwhile, so the way back lists how many people it concerns, and the undo is refused while there are any.
