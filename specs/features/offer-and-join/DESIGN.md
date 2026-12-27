# DESIGN: Offer and join

Status: Approved by the owner, 2026-12-26
Spec: [SPEC.md](SPEC.md) (approved 2026-12-26). Plan: [PLAN.md](PLAN.md). New decision: [ADR-008](../../../docs/decisions/ADR-008-sealed-personal-files.md).

## 1. The idea
**An offer is a stack of versions, and only the top one can be answered.** Approving a version freezes it. The person accepts that exact version and that exact file. Joining then copies the accepted version into an employee record in one step.

Nothing here touches the test room.

## 2. Data
Every table carries `companyId`, the lock and link checks, like all others.

**Part A, migration `7_offers`**

| Table | Holds |
|---|---|
| `Offer` | The candidate, the drive if there is one, state, live version number, last day to answer, how it ended and why, the employee it became, a counter so two editors can't overwrite each other |
| `OfferVersion` | Number, the terms (FR-A3), its letter; what HR typed for the template, sealed, salary included; who prepared, submitted, approved or returned it; the answer: when, name typed, letter fingerprint, or decline reason, or the paper copy and who recorded it |
| `LetterTemplate` | Name, text with `{{blanks}}`, retired or not |
| `OfferFile` | Belongs to an offer. Kind (letter, signed copy, document, appointment letter), name, type, size, fingerprint, sealed bytes |

**Part B, migration `8_joining`**

| Table | Holds |
|---|---|
| `Joining` | One per accepted offer: joining date, the person's details, background check, hold |
| `JoiningTask` | Task, owner (HR, the manager, or one employee), days from joining, who ticked it and when |

`OfferFile` gains the document asked for, its review state and the reason for asking again. The two templates (documents, tasks) are company settings, not tables.

**States**

```
draft -> waiting -> sent -> accepted -> joined
           |          |          |
           v          |          +--> did not join
         draft        +--> declined
       (returned)     +--> expired (extend to reopen)
any of draft, waiting, sent, accepted -> withdrawn
sent, accepted -> draft (a new version)
```

- **Expired is worked out from the date,** never stored, like an employee's status. Extending the date is the only edit allowed on a sent version, and it is logged.
- **One live offer per person** (draft to accepted) is a database rule, not only a check.
- **An approved version is frozen by the database.** Its terms and letter cannot be changed by any code path.
- **Task due dates are not stored.** They are the joining date plus the days, so moving the date moves them all.
- **The offer points to the employee,** not the files. So letters and documents reach My record through the offer, and a rehire keeps both sets.

## 3. Who sees what
One file decides: `src/lib/offers/access.ts`, using the same scope rule as employee records.

| Person | Offer | Letter, documents | Can do |
|---|---|---|---|
| Company Admin | All | Yes, logged | Everything, but not approve their own |
| HR with employee access | Where the legal entity and location are theirs | Yes, logged | The same |
| HR without it | The status on the drive and candidate page | No | Nothing |
| The candidate | Their own, once approved | Their own | Answer, add details and documents |
| Manager, task owner | Name, role, location, date, their task | No | Tick their tasks |
| College Admin, Interviewer, Viewer | Nothing | No | Nothing |

Legal entity and location are asked first and needed even for a draft, because they decide who may see it. This is slightly stricter than the spec, which needs them only to submit.

**Password resets, the back door.** Today any HR user can give any candidate a new password. With a salary letter behind that sign-in, a reset is a way in. So from approval until the offer ends:
- Only someone who may see the offer can give that person a new password, change their email or switch the account off. This covers the single reset, bulk reset, student upload and credential downloads.
- Approval makes a temporary password that was never replaced stop working. Whoever handed it out earlier may still have it. HR then gives a new one from the offer.
- Every new password the person was ever given shows on the offer, with who and when. It is part of the acceptance record.
- What stays: someone who may see the offer could reset the password, sign in as the person and accept. The record would show the reset. No in-app acceptance can rule this out.

## 4. Accepting
In one database step, with the offer row held:
1. The state is *sent*, the version is the live one, and today is on or before the last day.
2. The person has set their own password, not the one HR gave them.
3. Name typed matches the name on the offer, ignoring case and spacing. Password is right; tries are limited, sharing the count with the password page.
4. The stored letter is opened and its fingerprint compared.
5. The answer is written, with the log entry. If either fails, neither is kept.

Withdraw, revise, extend and accept all hold the same row, so one wins and the other is told what happened.

## 5. Files
See [ADR-008](../../../docs/decisions/ADR-008-sealed-personal-files.md).
- Letters: PDF. Documents: PDF, JPG, PNG. The type is read from the bytes, not the name. Up to 5 MB each, 15 per person.
- PDFs are opened in a separate worker. Damaged, locked ones are refused, and so are any that run scripts, start programs or carry files inside. Files are only ever downloaded, never opened inside Axiom.
- Sealed with AES-256-GCM before they are stored, tied to their own row, so one file can't be swapped for another.
- One download address, `/api/offer-files/[id]`. It writes the log entry first; if that fails, nothing is sent.

**Size.** Sealed as raw bytes, a file grows by 29 bytes. The sealing used for imports would add about 78%, so files get their own small function. A thousand joiners with four 1 MB files is about 4 GB; the limit allows 75 GB. We check Railway's disk before Part B.

**Letters from a template** *(added 2026-12-26)*
- A template is plain text. `{{name}}`, `{{job title}}`, `{{joining date}}` and the other terms fill themselves in. Any other blank, such as `{{salary}}`, becomes a box HR fills.
- Saving the offer makes the PDF again from the template and the terms. An empty blank stops it being submitted.
- The PDF's built-in fonts cover English and Western European letters. "₹" prints as "Rs."; other scripts are refused with a clear message, and HR uploads a PDF instead.

**Signing** *(added 2026-12-26)*
- Drawn on screen, or typed for anyone using a keyboard. Name and password are needed either way.
- The approved letter is never altered. The signed copy starts with that letter byte for byte, plus one page: signature, name, time, version and the letter's fingerprint. This works for any letter, uploaded or made here.
- It proves who had the sign-in and what they saw. It is not an Aadhaar or certificate signature; the page says "Signed in Axiom", nothing more.
- PDFs people upload are read and signed in a separate worker with a memory and time limit, one at a time.

## 6. Joined
**Joined** runs in one step under the lock that already makes employee changes one at a time:
1. Refuse if there is no acceptance, a hold is on, or the date is in the future.
2. Create the employee with today's `addEmployee`, or reopen the old record with `rehire`. Both are split so they can run inside this step. Their rules (numbers, emails, loops, retired departments) apply unchanged.
3. Copy the person's details and the link to their tests.
4. Mark the offer joined.

If any part fails, none is kept.

**Rehire match.** Axiom suggests people who left with the same personal email or phone. HR decides; nothing is matched on its own.

## 7. Clean-up
Added to the hourly job that exists.

| When | What goes |
|---|---|
| 30 days after declined, withdrawn or did not join | Every file, what was typed for the letter, **and** the personal details. The fingerprint stays, so a copy can still be checked |
| 30 days after an unanswered offer expires | It closes as expired, then the same |
| 12 months after it ended | The offer itself |

The salary letter goes at 30 days too. The spec said "documents"; keeping a refused salary letter for a year has no use.

A person whose offer is live, or who joined, can't be deleted as a candidate. After that the offer goes with them.

## 8. Screens
All use the existing cards, tables, forms and badges.

| Screen | Address | Who |
|---|---|---|
| Offers: waiting for you, then the rest, by state | `/console/offers` | Company Admin, HR with access |
| New offer; hire from outside a drive | `/console/offers/new` | The same |
| Letter templates | `/console/offers/templates` | Company Admin, HR who see all |
| One offer: terms, letter, versions, joining | `/console/offers/[id]` | The same |
| Joining: this week, later, late (Part B) | `/console/joining` | The same |
| My offer: read, answer, then Before you join | `/me/offer` | The candidate |
| My tasks (Part B) | `/my/tasks` | Employees who own one |

```
Priya Nair                          Waiting for approval
Analyst · Bengaluru · joins 12 Jan 2027       Version 2
---------------------------------------------------------
 Terms                          | What happened
 Legal entity   Acme India      | 26 Dec  Submitted, R. Iyer
 Department     Risk            | 24 Dec  Sent back, A. Shah
 Manager        Meera Rao       |         "Wrong grade"
 Answer by      5 Jan 2027      | 23 Dec  Version 1, R. Iyer
 Letter   [Open letter] Logged  |
---------------------------------------------------------
 [Approve]  [Send back]
```

- **Candidate's home:** one card above the tests, only when there is an offer. Without one, the page is as it is today.
- **Accept** states its effect: "You accept version 2 of this offer. You'll join on 12 January 2027."
- **Being revised:** the person sees "Your offer is being updated", and can't answer.
- **HR's menu** gains Offers with a count waiting for them, and Joining in Part B.
- **On a phone:** tables become stacked rows; terms sit above history.

**States.** Empty Offers: "No offers yet. Open a drive's Selected list, or add someone hired outside a drive." If Structure has no legal entity or location, the page says so and links to it. If nobody else could approve, it says that before the form.

## 9. Interfaces
Server actions, checked on the server, plus two upload routes and the download. Refusals follow today's pattern: 401 signed out, 404 outside someone's access. Recorded in docs/API_CONTRACTS.md when built.

## 10. What existing parts must change

| Part | Change |
|---|---|
| Round decisions | Refused for someone with a live offer from that drive |
| Reset, bulk reset, upload, switch off, delete | Section 3's rule |
| `createUser` for outside hires | A candidate with an email and no college. Every list that shows a college must cope |
| `addEmployee`, `rehire` | Split to run inside a larger step; same behaviour |
| Two-company test | Every new page, action, route and table joins it, or it fails |

**Way back.** Both migrations only add. Release 7 keeps working on them, but it does not know the reset and delete rules. So after the first approved offer, fix forward rather than go back.

## 11. Alternatives rejected
- **Editing an offer in place, with a history log.** Then "what did they accept?" depends on reading a log correctly.
- **Files in cloud storage.** A second place to secure, pay for and separate by company, for a few gigabytes. Revisit past 20 GB.
- **Reusing the resume table.** It holds one unsealed file per person, open to interviewers.
- **pdfkit for writing letters.** It cannot add a page to an existing PDF, which signing needs. `@cantoo/pdf-lib` does both.
- **Placing the signature inside the letter's own page.** Every uploaded letter is laid out differently; it would land on top of text.
- **A workflow engine for approval.** One approver needs two columns.
