# Review: Roles and users (release 33)

Two independent reviews of the finished code on 2027-01-02, one for security and one for correctness, each by reading. The fixes were reviewed by nobody but the author.

## Security

| # | Level | Found | Done |
|---|---|---|---|
| 1, 2 | High | With Employees at Manage, a role could link an employee's account or give it a new password, then sign in and approve as that person | Giving, resetting and ending an employee's sign-in is HR's and a Company Admin's |
| 3 | High | With Time at Manage, a role could record leave, which is approving it | Recording leave is HR's and a Company Admin's |
| 4 | High | The same with settling a day, which answers a correction | Settling is HR's and a Company Admin's |
| 5 | Medium | A role could make itself somebody's manager and approve as that | Refused on the record, in an offer and by a file; also for the holder's own team. `staff-limits` |
| 6 | Medium | An offer, appointment or promotion letter added to a record showed the pay without the salary tick | Those need the tick; "something else" needs the papers tick. `staff-limits` |
| 7 | Medium | The record's timeline gave reasons from Probation and Exits to who has neither | Left out. `staff-limits` |
| 8 | Low | The new-offer page names any candidate whose ID or email is given | Kept: offers go by the employee's place, and an offer to somebody new needs it. IDs can't be guessed |
| 9 | Low | A comment's label can show the title of a test out of reach | Kept: a title, no result |
| - | Own | A role could put its holder on a help desk and read its private questions | Refused. `staff-limits` |

## Correctness

| # | Level | Found | Done |
|---|---|---|---|
| 1 | High | Saving a user dropped places that had since been retired | Chosen ones stay in the list. `roles-users` |
| 2 | High | A mandate given to somebody with a made role read "not given to anyone" | Fixed. `field-home` |
| 3 | Medium | Changing a user to "Employee only" ended on "not found" | Goes to the list |
| 4 | Medium | "Saved" was lost when the role changed | Fixed |
| 5 | Medium | "Given to" refused to save when the one who saves was on it | Theirs stays as it was. `roles-users` |
| 6 | Medium | The agent never asked anybody with a made role | It asks by what the role opens. `agent-who` |
| 7 | Medium | "Reset and download" showed without the downloads tick | Hidden; it was refused already |
| 8 | Low | An employee who has left could be added | Refused. `roles-users` |
| 9 | Low | Messages that didn't say what to do, focus lost after adding, dead links on a drive | Fixed |
| 10 | Low | Two admins editing one user: the last wins | Kept: the spec asks for the check on roles only |

Found by measuring and in the browser, after the reviews:
- A role with some jobs waited 0.4 to 0.9 s for lists with results: one join for each job. Now one condition for all: 0.06 to 0.13 s.
- The same place let a role with every job read a result somebody took for their college, if that person had applied for any job. Closed. `staff-reach` "results: of the job they applied for".
- Saving somebody as "Employee only" said nothing; the menu said "Overview" for the page "Dashboard"; tick boxes were squeezed on a phone. Fixed.
- Candidates ran off the screen with a long organisation name, also for today's roles. Fixed.

A second security review, of the fixes, found three more. All fixed, each with a test in `staff-limits` that failed first:
- **Medium:** correcting or undoing a change of manager, or undoing somebody else's file, could bring people back under the person with the role, whose leave they would then answer. Refused. A role undoes only files the same person confirmed.
- **Medium:** a file could give somebody a last day while their resignation waited for HR. A role's file no longer changes when somebody who is here leaves; that is for Exits.
- **Low:** the timeline said "Probation until" to a role without Probation.

It is strict on purpose: somebody who ever reported to that person can't have their change of manager corrected or undone by them, only by HR or a Company Admin.

## Rulings made while building

- A letter prints the salary, so opening or making an offer needs the salary tick; joiners' documents need the papers tick.
- Private details need Employees at Manage. Probation and notice terms need both Probation and Exits.
- The Hiring card, linking a candidate, and deciding a resignation are HR's and a Company Admin's.
- Desk questions open at See of Assets, without answering. Exporting them needs the downloads tick.
- Axiom's own roles are read as a sentence and can be copied. Company Admin can't.
- Nobody edits themself. A password is always made by Axiom and shown once.
- "Campus recruiter" and "Experienced recruiter" are made once; removed, they stay removed.
- Log entries hold no name and no email.
- A made role sends candidates' reminders only where it reaches all of that kind.
- The lists of who waits for an approval are not on a made role's dashboard.
- The record of what the eight roles open was made on release 31, the code before this one, not on "release 32" as the plan says.

## Still shut for made roles; the owner may open them later

Combined ranking and its export; job roles and their hiring plans; deleting candidates and tests; adding organisations; creating an opening when the role has only those given to it; pictures from other people's interviews; exporting every employee. In field hiring: answering exceptions, recording first visits, replacing who backed out, audit packs, setup.

## For the owner to know

- Confirming the account of somebody who applied by themself gives reach to that candidate.
- The sign-ins file from moving in needs no downloads tick. Opening one paper needs the papers tick only.
- Somebody with Exits at Manage can close a leaver's sign-in, also an HR user's, never a Company Admin's.
- Somebody with Time at Manage can change a leave balance, with a reason, in the log.
