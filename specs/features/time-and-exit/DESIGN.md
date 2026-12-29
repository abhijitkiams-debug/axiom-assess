# DESIGN: Time and exit

Status: Approved by the owner, 2026-12-28
Spec: [SPEC.md](SPEC.md) (approved 2026-12-28). Plan: [PLAN.md](PLAN.md). New decision: [ADR-010](../../../docs/decisions/ADR-010-leave-as-entries.md).

## 1. The idea
**One calendar answers every question.** For any person and any day it says: working, half, off or holiday. Leave asks it how many days a request uses. Exit asks it when wages are due. Attendance asks it whether someone was missing. It is one pure function with one set of tests, so the three parts can't disagree.

**Nothing important is a stored total.** A balance is the sum of its entries. A day's attendance is worked out from its marks. Only a closed month is written down, because payroll has to be able to trust it.

## 2. Four releases, not three
Design showed that rosters are as large as the rest of attendance, and most people don't need them. The spec allows the split (section 15).

| Release | Holds | Spec |
|---|---|---|
| 12 | Leave and holidays | FR-A1 to FR-A17 |
| 13 | Probation and exit | FR-B1 to FR-B15 |
| 14 | Marking attendance, one shift per group, corrections, the monthly sheet | FR-C1 to C6, C8, C9, C11 to C13 |
| 15 | Rosters, swaps, overtime | FR-C7, C10 |

In release 14, someone on a rotating shift already has the right days off, from their pattern.

## 3. Data
Every table carries `companyId`, the lock and link checks. Amounts of leave are whole numbers of **hundredths of a day**, so 1.67 a month never drifts.

**`9b_leave`**

| Table | Holds |
|---|---|
| `WorkPattern` | Name, group, place in the order, a start date, and up to 42 days: working, half or off. The last in the order covers everyone and can't be removed; it starts as Monday to Friday |
| `PatternFor` | One person's own pattern, from a date |
| `Holiday`, `HolidayPick` | Location, day, name, optional or not; who picked which optional one |
| `LeavePolicy` | Name, group, place in the order, first month of its year, on or off |
| `LeaveType` | One list for the company: name, paid, private (D6). A balance belongs to a type, so it survives a move to another policy |
| `LeaveRule` | One policy's rules for one type, from a date (FR-A4) |
| `LeaveEntry` | Person, type, leave year, amount, kind, the day it counts, when it lapses, why, by whom. Never edited |
| `LeaveRequest` | Person, type, dates, note, state, who answered, why |
| `LeaveDay` | One row for each half day used |
| `LeaveFile` | A sealed document (ADR-008) |

**`9c_exit`**

| Table | Holds |
|---|---|
| `Probation` | Employment period, end date, the manager's view, the decision |
| `Exit` | Employment period, kind, state, dates asked for, reason, note, when access was closed, when letters were released |
| `ExitTask` | The same shape as `JoiningTask` |
| `EmployeeFile` | A sealed letter that belongs to an employee. Today letters can only belong to an offer |

`LetterTemplate` learns what it is for: offer, confirmation or leaving. Existing ones stay "offer".

**`9d_attendance`**

| Table | Holds |
|---|---|
| `AttendanceRule` | Group, place in the order, how they mark, whether place is needed, their shift |
| `Shift`, `Site` | Name, start, end, break, grace; name, point, distance |
| `Mark` | Person, In or Out, time, time received, source, a one-time key. Never edited |
| `MarkPlace` | Where, how accurate, which site. Apart from the mark, so deleting it after 90 days leaves the mark |
| `DayFix` | A correction asked for: the day, times, reason, answer |
| `Sheet`, `SheetDay` | A closed month for one entity, and each person's days in it. The database refuses any change |

**`9e_rosters`:** `RosterDay` (person, day, shift or off, published), `Swap`, `Overtime`.

**The database refuses, whatever the code does:** two leaves on one half day; the same grant twice; the same mark twice; a second open exit for one person; any change to an entry, a mark or a closed sheet.

## 4. Which policy is someone's?
Patterns, policies and attendance rules all work the same way: an ordered list, each tied to a group, and **the first that fits wins**. The groups are the ones that exist (`PeopleGroup`).

- Who fits is worked out for the day in question, from the dated record. Someone who moves on 1 April has the new policy on 1 April.
- A request keeps the rule it was made under. Changing a group or a policy never touches an answered request or a past entry.
- A group in use can't be deleted, and changing its rules says first how many people move.
- A person no leave policy fits is listed for HR. They can't ask for leave until one does.
- After a move, a type the new policy lacks stays visible with its balance, and HR sees it.

## 5. Leave

**Earning.** The hourly job writes what is due: at the year's start, each month, or by days worked. Each grant has a key made of person, type and period, so running it twice, or after three days of downtime, gives the same result. Joining mid-year gives a share. An exit takes back the unearned share of a start-of-year grant; cancelling the exit returns it.

**A rule change has a start date.** It counts for grants from then on. A grant already given stays; HR can correct it.

**The balance on a later date** uses the same function that writes grants, run forward. What the page promises and what the job gives can't differ.

**Counting a request.** Dates become half days. The calendar drops days off and holidays, unless the rule counts them. What is left is used from the year each day belongs to, from the days that lapse soonest.

**Saving.** Asking, answering and cancelling hold one lock per person, check again, then save the request, its half days and the entry together. Pressed twice, the second finds it done. Days are held from the moment of asking, so two requests can't both spend the last day.

```
Request:  waiting --approve--> approved --cancel--> cancelled     (after it starts, the approver agrees)
             |--turn down--> turned down
             +--cancel--> cancelled
```

**Who answers.** Anyone above them in the reporting line, or HR in scope, never themselves. It shows first in the direct manager's list. It moves into the next manager's and HR's list when there is no manager, the manager is away today, or it has waited 3 days.

**Later changes.** A new holiday, pattern or location recounts approved leave from tomorrow on. Days given back are a new entry. If a recount would need more days, nothing is taken; HR gets a list.

**Year end.** HR sees each person's days to carry, lapse or mark for encashment, and confirms. Until then the carried days can be used, shown as "to be confirmed". One source says leave that was asked for and refused carries without limit, so the list shows those days and HR decides.

**Opening balances.** The importer's file reading, column matching and check sheet are used again: one row a person, one column a leave type, one date. It is its own kind of import with its own undo, which refuses once someone has used the days.

**Private leave** (maternity and the like) is recorded by HR. The manager and team see "Away" and the dates. The manager's approval page shows the type and note of ordinary leave only.

**Settled while building** (release 12)
- Every entry names its leave year by the day it starts. Carrying over is two entries, out of one year and into the next. Leave is one entry a day.
- A grant is written once, by its key. A change of settings or groups never takes back what was given. What a move, the end of a policy or leaving takes is a difference, so each can be taken back.
- An opening balance sets the balance at its date; nothing given before that date is added to it.
- Rules can be edited freely until the policy is switched on, then only from a day today or later. How days are given can change only on the first day of a leave year. The month the year starts can't change once on.
- A request follows the rule of its first day. People report past leave themselves up to 31 days back. Nobody asks more than two years ahead.
- Kinds that HR gives, such as maternity, are given together with the request when the policy covers its length.
- Leave before a waiting period in months stands in for "open during probation" until release 13.
- With no work pattern set for everyone, Monday to Friday is used. A policy with no group covers everyone but contractors.
- A department that leave goes by, or a group it uses, is moved or changed only by someone who looks after everyone.
- The team calendar shows 50 people a page.

## 6. Probation and exit

**Probation** begins by itself for anyone whose period starts on or after the day HR switches it on. The hourly job does this, so it covers joining, adding by hand and importing without touching any of them. People already here are left alone; HR can set a date for one.

**Notice and probation lengths** are one short ordered list in Settings: entity, employment type, months of probation, days of notice during and after.

```
Exit:  asked --HR confirms the last day--> confirmed --last day passes--> left
         |--withdrawn by the person            |--cancelled by HR, until the last day has passed
```

- "Left" is worked out from the date, as today. It isn't a state anyone sets.
- **One place for dates.** Confirming calls the function that saves leaving today, inside the same save. The Leaving form on the record becomes "Start an exit". Imports still bring dates directly; those people show as "no exit started", with a button.
- That function already refuses someone who still has reports, and the last Company Admin. The exit page shows both before HR presses.
- **Resigning asks for the password,** as signing a letter does.
- **Exit tasks** appear in My tasks beside joining tasks. A task shows name, role, place and last day, never the reason.
- **Final wages due** is the second working day after the last day, by the location's holidays and the company's usual week. Retirement and death show two months.
- **Leave left** on the last day is shown by type. No rupees.

**Closing access.** Today's *Stop sign-in* only unlinks someone who has a staff account, and the account stays on. That is right for a mistake and wrong for a leaver. So exit gets its own step:
- "Close now" switches off the linked account whatever its role, and ends running sessions at the next click.
- At the end of the last day the existing check does the same on its own.
- An account with the same email that isn't linked is shown as **still open**, with a button for a Company Admin. HR types the work email, so an address alone doesn't prove whose account it is.
- Interviews booked with them, offers waiting for them and tasks they own are listed. Nothing is reassigned silently.

**Letters** are made by the existing template and PDF code, sealed, and shown to HR before release. New blanks: employee number, last day. Release waits for the tasks marked "needed for letters", or a reason. The person can download them while their sign-in works; HR can always.

**Settled while building (release 13)**
- Probations and exits belong to one time someone works here. Rehired, they start with neither, and the old exit can no longer touch their record; its checklist and letters go on.
- Which length counts: the entry that fits someone most closely. The list isn't put in order by hand, and "everyone else" always stays.
- A probation ends the day before the same date some months later. Once its date passes undecided, notice is still that of probation.
- Notice counts from the day after it is given, which is the day it was entered unless HR gives another. A later day someone asks for is kept.
- Ending a probation, HR chooses Dismissed or Contract ended. Cancelling that exit opens the probation again.
- Extending clears the manager's view and asks again. Correcting a joining date moves a probation nobody has touched.
- A resignation HR writes down is a resignation: the person and their managers see it at once (BR-8), without HR's note. Every other kind is known to HR alone until the last day is confirmed.
- Leave during notice: the manager's yes waits for HR. HR's own answer is enough, whether or not the manager has answered.
- A letter made before the last day changed can't be released. Release covers all of an exit's letters.
- Leavers count once their last day has passed. The share is against the average of the start and the end.
- Whole-company export gains exits only; leave has its own downloads.

**Death:** no notice, no letter to sign, the emergency contact shown to HR, and different words throughout.

## 7. Attendance

**One button.** `POST /api/attendance/mark` takes one or more marks, each with a random key made on the phone. It checks the session, then writes one row each. It takes no company-wide lock, so a thousand people at 9:30 don't queue.

**Without signal.** The Attendance page installs a small service worker: it keeps that page and its button on the phone, and nothing else. No names, balances or lists.
- Marks wait on the phone and go when signal returns, also after signing in again.
- They belong to the person who made them. On a shared phone they are never sent as someone else.
- The server trusts its own clock for marks that arrive at once. For late ones it keeps the phone's time and the time received, and shows both. A mark more than 5 minutes in the future, or 7 days old, becomes a correction to ask for.

**Place.** The site forbids location on every page today. That opens for the Attendance page alone. The phone asks the person first. If they say no, or it fails, the mark still counts and is flagged "no place". A page beside the button says what is kept, who sees it and for how long.

**A day's state** comes from one function: marks, shift, leave, calendar, and approved corrections. Leave and holidays come first. In to Out pairs make the hours. A device file without In or Out uses the first and last mark. Anything unclear says "incomplete", never a guess.

**Shifts over midnight.** A mark belongs to the shift that is nearest, looking from four hours before its start to eight hours after its end.

**Closing a month.** HR closes one entity at a time. Every day is written to the sheet as it stands. Later changes, by any route, are found by comparing the sheet with the day's state now, for the last three closed months. The differences go into the next sheet. No code path has to remember to report itself.

**Rosters (release 15)** are one more source for the same calendar: a published day replaces the pattern's day. Approved leave on a changed day is recounted as in section 5. Overtime is offered as hours past the shift and counts only when approved. HR is warned at 48 hours a week, 144 a quarter, and a week with no day off.

**Settled while building (release 14)**
- A rule names a group; contractors mark only if a rule's group includes them. Whoever no rule covers counts as present on their working days.
- A rule starts today or later. For a device's file it may start up to 31 days back. Once started, only its end can change. A shift that a rule uses keeps its hours; make another one instead.
- Someone whose marks come from a device can't press the button, and a file brings in nobody else.
- Which shift a mark belongs to: the nearest, from four hours before its start to eight hours after its end. Halfway between two, an In goes to the later one. Without a shift, it is the day it was made.
- Hours to days, to the nearest half: three quarters of the shift or more is a whole day, a quarter or more is half. The break comes off only once someone was there longer than half the shift. Without a shift, any In and Out is a whole day.
- Late in and early out are shown, past the grace. They never cut a day.
- A mark that arrives a minute or more after it was made is "sent late".
- Whether a mark was at a site stays with it. The coordinates go 90 days after the press.
- Corrections reach 62 days back. The first month an entity closes may be any finished one; then they close in order.
- Only what counts makes a correction to a closed month: not minutes, not a renamed kind of leave.
- A device's file can't be taken back. Wrong days are settled or corrected. Nobody brings in their own rows. In a file with an In and an Out column, 00:00 is no mark and the same time in both is one. Without In or Out, marks within five minutes are one. Double presses that do say In or Out leave the day to settle, until a real file shows how common they are.
- Who is in a group stays once an attendance rule for it has started, and so does the order of two rules that counted on the same past day. Days are worked out again each time, so either would rewrite them.
- At most 40 marks from a phone within a day either way.
- Days older than the last three closed months can't be settled: no sheet would show it. Settling a day answers the request that waited for it.
- Without signal the phone shows a page of its own, with no names. It knows only whose phone it is, until someone opens the sign-in page. Waiting marks go when their owner opens the page again with signal and signed in; phones don't allow it in the background.
- Location is allowed by address, and a browser goes by the address it loaded, so links to and from Attendance load the page anew.

**Settled while building (release 15)**
- A team is the people who report directly to one manager, as of today. Managers also make the rosters of managers below them; HR makes those of everyone in their scope, including people with no manager.
- Only today and later can change, up to 26 weeks ahead. A holiday stays a holiday on a published day.
- Filling takes each person's usual day and shift, and stores them. Publishing covers the whole team's week; leave is recounted then.
- A change to a published day counts at once and is marked "Changed". A published day can't go back to a draft.
- A swap is for one same day, after today, between two people with the same manager whose published days differ. Neither may be on leave, or asking for it, that day. Either can take it back until it is approved, and it can be approved up to that day. Changing one of the two days in the roster cancels it. All of this is checked again when they agree and when it is approved.
- Overtime is not asked for. It is read from the marks: 30 minutes or more past the shift, or all the hours of a day off. It counts once a manager or HR approves; there is no part approval. The answer can change while a sheet can still show it. A day is either overtime or a day in lieu, never both. With approved leave, hours count from what is still owed that day. Hours that grow after an answer wait again; those approved go on counting.
- HR is warned when a week has more than 48 hours, or work on all seven days, and when approved overtime reaches 144 hours in a calendar quarter. Whoever makes a roster sees the first two for the planned week.
- Hours past the shift wait on Team attendance and on HR's Hours tab. The menu doesn't count them: that would read everyone's days on each page.

## 8. Who sees what

| Person | Leave | Exit | Attendance |
|---|---|---|---|
| Company Admin, HR for everyone | All; keep policies, patterns, holidays | All; keep templates, lengths | All; keep rules, close months |
| HR for some places | Those people | Those people | Those people; close their entities if they see all of it |
| Manager, direct or above | Dates, type, note, balance. Private types: dates only. Never documents | Their people's, with reason. No letters | Their people's days and flags; place only when flagged |
| Employee | Own; the team's "Away" | Own | Own, with their place |
| Interviewer, Viewer, College Admin, candidate | Nothing | Own tasks only | Nothing |

The rules use `viewerFor`, `peopleWhere` and `mayManage`, which exist and are tested. Outside them: "not found". A draft roster is seen only by whoever may make it. Colleagues with the same manager see each other's published shift for a day they could swap, and nothing else about it. One exception: a legal entity's month shows whoever worked there then, also after they moved.

## 9. Screens

| Screen | Address |
|---|---|
| My leave: balances, ask, my requests | `/my/leave` |
| Approvals: leave, later corrections and swaps | `/my/approvals` |
| Team calendar | `/my/calendar` |
| Resign, my exit | `/my/leaving` |
| Attendance | `/my/attendance` |
| Leave: requests, balances, year end | `/console/leave` |
| Policies, types, patterns, holidays | `/console/leave/setup` |
| Probation and exits; one exit | `/console/exits`, `/console/exits/[id]` |
| Attendance: today, odd days, months | `/console/attendance` |
| My roster and swaps | `/my/roster` |
| Rosters of a team | `/my/roster/team`, `/console/attendance/roster` |
| Hours past the shift, warnings | `/console/attendance?tab=hours` |

```
My leave
 Earned 11.5     Casual 6     Sick 12
 3 booked        ·            ·
 [ Ask for leave ]
------------------------------------
 Earned      Thu 14 Jan  to  Mon 18 Jan
 First day [Whole v]  Last day [Whole v]
 3 days. Free: Fri 15 (Pongal), Sun 17.
 After this you have 8.5.
 Note (optional) [                  ]
                             [ Ask ]
```

- **Approvals** show the count in the menu on every page, since nothing is emailed.
- **On a phone** the calendar is a list by day. On a desk it is a grid. Colour never carries meaning alone.
- `/my/leave`, `/my/calendar` and `/my/attendance` are shown only when they apply, so the menu stays short.
- **States.** No policy: "Leave isn't set up for you yet. Ask HR." No requests: "Nothing waiting."

## 10. What existing parts must change

| Part | Change |
|---|---|
| `membersOf` in `people/groups.ts` | Its rule becomes a function others can use, for any date |
| `setLeaving` in `people/changes.ts` | Can run inside another save, as `addEmployeeIn` does |
| Leaving form on the employee record | Starts an exit |
| `myTasks`, `tickTask` | Include exit tasks |
| Letter blanks and templates | A purpose; two new blanks, only for employees' letters |
| Undoing an import | Refuses, in plain words, once someone it added has leave, an exit or marks |
| Company export (FR-B24) | Gains leave, exits and sheets. Customers stay free to leave |
| Hourly clean-up | Grants; documents one year after their leave year; places after 90 days |
| `next.config.mjs` | Location allowed on one page |
| Two-company test | Every new page, action, route and table joins, or it fails |

**Way back.** Each migration only adds. The release before keeps running on it. Going back from 13 leaves exits invisible, but the dates on the record still stop a leaver. Release 12 knows nothing of exits, so once they are in use: retire the templates that aren't for offers before going back, and until coming forward again don't change a last day, answer leave of someone leaving, or undo an import. Marks made in 14 stay stored.

## 11. Speed
- Balances for 1,000 people over three years are about 150,000 entries. Lists sum them in one query with an index on person and type.
- The team calendar loads people, patterns, holidays and leave once each, then works in memory: 1,000 people by 31 days.
- Every raw query over a locked table is measured with 1,000 people. `COALESCE` in a condition is not used (ENGINEERING_LEARNINGS, 2026-12-28).
- `SheetDay` grows by about 30,000 rows a month at 1,000 people. The disk warning that exists covers it.

## 12. Alternatives rejected
- **A stored balance, updated each time.** Faster to read, impossible to explain when it is wrong.
- **Writing every day's attendance each night.** A late mark or a backdated leave would then need repairs everywhere.
- **A phone app.** The one thing it adds here is marking without signal, which the web page can do.
- **A general workflow for approvals.** Three kinds of request with one approver don't need it. PRD Release 4 might.
- **Reusing `JoiningTask` for exits.** It hangs on an offer; many employees never had one here.
