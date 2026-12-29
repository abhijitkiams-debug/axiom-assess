# REVIEW: Time and exit

## Release 15: rosters (2026-12-29)
Two independent reviews: code and security. They read the code before the fixes below; nobody but the author has reviewed the fixes. No critical finding. No way was found to make a roster for another team, to approve one's own swap or hours, or to see a draft.

Proof: **failed first** = its test was seen to fail before the fix. **Seen** = in the browser. **Read** = no test shows it.

| # | Finding | Outcome | Proof |
|---|---|---|---|
| 1 | Half a day's leave and a long other half: the extra hours were measured against the whole shift | Fixed: against what is still owed that day | Failed first |
| 2 | Hours that grew after an answer still read "Approved", and nobody was asked about the rest | Fixed: the day waits again; the minutes approved go on counting | Failed first |
| 3 | A manager's answer about hours could be replaced unseen by HR's, or the other way round | Fixed: refused when the answer on the page is no longer the one stored; the log says what was there before | Failed first |
| 4 | A swap could be approved after one of the two had left, moved to another manager, or got a holiday that day | Fixed: all of it is asked again at each step | Failed first |
| 5 | A former colleague's shift went on showing on a swap | Fixed | Failed first |
| 6 | Leave a colleague had asked for, not yet approved, could be read from who can be asked to swap | Fixed: the list leaves out approved leave only, and the refusal doesn't say why | Failed first |
| 7 | A week over the end of a quarter warned only about the new quarter | Fixed | Failed first |
| 8 | A day without an Out counted as a day of rest | Fixed | Failed first |
| 9 | Once someone else had changed a day being edited, every later save was refused, and their change stayed out of sight | Fixed: theirs shows, the cell says so, the rest can be saved | Seen |
| 10 | Links inside Axiom dropped unsaved changes without a word | Fixed: it asks first | Seen |
| 11 | Taking work off a day someone has leave on gives the leave back for good, without warning | Fixed: it asks before saving, and says so before publishing | Seen |
| 12 | A draft nobody published, long past, kept a shift from being removed | Fixed | Failed first |
| 13 | Swaps ended by a change to the roster were not in the log | Fixed | Failed first |
| 14 | Asking and cancelling swaps had no limit | Fixed: 30 an hour | Read |
| 15 | Counting leave again read 400 days of rosters | Fixed: only from the first day of the leave | Read |
| 16 | A screen reader read a day's list without its notes | Fixed | Read |

Found by the author in the browser, and fixed: days in a row of the roster didn't line up when one had a longer note (seen).

**Rulings**
- With a whole day's approved leave, all hours worked that day are past the shift. A manager can approve them; the leave stays unless it is cancelled.
- Leave given back by a roster change isn't booked again when the day changes back: the person may have made other plans. They ask again.
- The log of publishing says the week and how many days. The values are on the roster itself, and each later change is logged with what was there before.

**Left as they are**
- Saving takes one lock for each person in the team. Postgres here has room for about 6,400 at once, so one team of 1,000 is fine, six at the same moment are not.

## Release 14: attendance (2026-12-29)
Two independent reviews: code and security. They read the code before the fixes below; nobody but the author has reviewed the fixes. No critical finding. No way was found to read or change another company's data, or to answer one's own correction.

Proof: **failed first** = its test was seen to fail before the fix. **Seen** = in the browser. **Read** = no test shows it.

| # | Finding | Outcome | Proof |
|---|---|---|---|
| 1 | A device that writes 00:00 for "no punch" made an absent person present, and one punch repeated in both columns left a stray Out on the next day | Fixed: 00:00 in an In or Out column is no mark; the same time in both is one mark | Failed first |
| 2 | Pressing twice at the door, in a file without In or Out, read as a finished day of no hours: absent, and straight to payroll | Fixed: marks within five minutes are one; the day is incomplete | Failed first |
| 3 | Changing a group, or the order of two rules, made people absent on days long past | Fixed: refused once an attendance rule for it has started. A new group or rule does it from a day on | Failed first |
| 4 | A month in which nobody worked could never be closed, and then none after it | Fixed: only the first month needs someone in it | Failed first |
| 5 | Someone could send marks by the thousand with a script. Marks can't be removed, so the pages for everyone would slow down | Fixed: 40 within a day either way, then a correction is asked for | Failed first |
| 6 | HR could settle a day four months back; no sheet would show it and nothing said so | Fixed: refused, with the reason | Failed first |
| 7 | HR settled a day while the person's request waited; approving that later undid HR's answer | Fixed: settling turns the request down, with HR's reason | Failed first |
| 8 | Two in HR closing different first months at once: the later one was closed without the earlier one's corrections | Fixed: one is told | Failed first |
| 9 | Pressing In on two phones in the same second kept both | Fixed | Failed first |
| 10 | A phone up to five minutes ahead could claim a later Out | Fixed: it gets the server's time | Failed first |
| 11 | A mark from a phone could take the name of one from a device's file, which was then dropped | Fixed: refused | Failed first |
| 12 | A place could last 97 days, and stayed on the phone with a mark that was refused | Fixed: 90 days from the press; the phone lets go of it | Failed first |

Found by the author in the browser, and fixed: a location question left unanswered kept the button waiting for good (now 20 seconds, then the mark goes without its place); "Asked" vanished after asking for a correction (both seen).

**Rulings**
- HR of a legal entity sees in its month whoever worked there then, also after they moved away. Payroll for that month needs it. In DESIGN section 8.
- Marking for someone on their own signed-in phone without signal can't be told apart from them. It shows as "Sent late", and the page says whose phone it is.
- A phone can lie about where it is. Place is a flag for a person to look at, not proof.

**Left as they are**
- Moving a department under another still changes who is in a group on past days. The next sheets list what changed, for three months back.
- A new rule for a device's file that starts in the past can't be placed above a rule that counted then.
- A place waiting on a phone whose owner never signs in again stays in that browser.

## Release 13: probation and exit (2026-12-29)
Three independent reviews: code, security and database. They read the code before the fixes below; nobody but the author has reviewed the fixes. No way was found to read or change another company's data.

Proof: **failed first** = its test was seen to fail before the fix. **Seen** = in the browser. **Read** = no test shows it.

| # | Finding | Outcome | Proof |
|---|---|---|---|
| 1 | HR for one place could switch off almost anyone's sign-in: type their email on an employee's record, start an exit, press "Close that account" | Fixed: only a Company Admin closes an account that isn't linked to the record | Failed first |
| 2 | After a rehire the old exit could still change the new job's last day, and close the sign-in | Fixed: refused; the page says they work here again | Failed first |
| 3 | After a rehire the person saw their old last day and couldn't resign | Fixed | Failed first |
| 4 | Two in HR change the dates at once: the second is refused, but pressing Save again undid the first | Fixed: the form then shows the saved dates | Read |
| 5 | A letter with an old last day could be released. Only a small badge said so | Fixed: refused, naming the letter | Failed first |
| 6 | "Decide" and "Make a letter" at the foot of a record opened a form at the top, out of sight and out of reach of the keyboard | Fixed | Seen |
| 7 | Notice given on paper ten days earlier: the right last day asked for a reason | Fixed: the day is worked out from the date HR enters, and the message names it | Failed first |
| 8 | A corrected joining date left the probation where it was | Fixed, unless someone has given a view, extended or set it | Failed first |
| 9 | Resigning while HR prepared an exit said "already being arranged" | Fixed: "You can't resign here just now. Talk to HR." | Failed first |
| 10 | A manager higher up could replace the manager's view, by direct request | Fixed | Failed first |
| 11 | Confirming a last day asked a question on a second connection while holding the first; two people at once could stall | Fixed | Read |
| 12 | The database let a probation carry a date and a name for a view or decision that wasn't there | Fixed | Failed first |
| 13 | Undoing the release left the probation switch on, so it would start by itself when the release came back | Fixed | Failed first |

Found by the author's own full test run, and fixed: an underscore in a work email stood for any character, so a colleague's account could show, and be closed, as the leaver's (failed first).

**Rulings**
- A resignation HR writes down shows to the person and their managers at once, as BR-8 says, and the person can withdraw it until HR confirms. Two reviewers asked. The form now says so.
- HR in scope may close a leaver's own linked account whatever its role, before the last day is confirmed too. FR-B10 asks for it, and it is logged.
- HR's answer to leave during notice is enough without the manager's.

**Left as they are**
- Going back to release 12 once exits are in use has limits, listed in DESIGN section 10.
- An exit's history is found by reading the whole log: 12 ms at 200,000 rows (TECH_DEBT 16).
- The sentence above the dates still speaks of the day the exit was entered while HR types another; the answer after saving uses the typed one.

## Release 12: leave (2026-12-28)
Two independent reviews, code and security. They read the code before the fixes below; nobody but the author has reviewed the fixes. No way was found to read or change another person's or company's leave by swapping an id.

Proof: **failed first** = its test was seen to fail before the fix. **Seen** = in the browser. **Read** = no test shows it.

| # | Finding | Outcome | Proof |
|---|---|---|---|
| 1 | Anyone could ask for leave in the year 2199, which would keep the server busy for everybody, again and again | Fixed: two years ahead at most, for HR too | Failed first |
| 2 | Take an optional holiday inside booked leave, then give it up: the day off stayed and wasn't counted | Fixed: refused while there is leave over that day | Failed first |
| 3 | Asking, attaching documents and cancelling, again and again, had no limit on storage | Fixed: 30 documents a person a leave year, closed requests included | Failed first |
| 4 | Balances could be downloaded for 2199, with the same effect as 1 | Fixed: two years ahead at most | Failed first |
| 5 | HR for some places could move a department, and with it people outside their places to another leave policy | Fixed: once leave goes by departments, only someone who looks after everyone can move one; leave is recounted at once | Test written before the fix, first run after it |
| 6 | Of private leave, a manager could see that a document was missing or part was unpaid | Fixed. For ordinary leave the manager still sees "Document needed" | Failed first |
| 7 | A pay or bank column could be matched as an opening balance by direct request, and its text kept with the reason | Fixed: refused, and the text is never repeated | Failed first |
| 8 | A request over the new year: once the old year ran short, the new year's days counted as short too | Fixed: each year for its own days | Failed first |
| 9 | On the last day of a year, leave below zero was passed on to the next year instead of counting as short (found while fixing 8) | Fixed | Failed first |
| 10 | An opening balance came out too high while last year's carry-over wasn't confirmed | Fixed | Failed first |
| 11 | Days given back after a year was confirmed carried on top of the limit | Fixed | Failed first |
| 12 | Someone with a last day could take days that day takes back | Fixed | Failed first |
| 13 | Changing yearly to monthly in the middle of a year gave days twice, or not at all | Fixed: only from the first day of a leave year | Failed first |
| 14 | A policy that ended, or a move, taken back again left people short | Fixed: what a move gives and takes is a difference, like leaving | Failed first |
| 15 | "Asked on" and the three days of waiting used the date in London, not the company's | Fixed | Failed first ("asked on") |
| 16 | When one of several answers was refused, the list still showed the others as waiting | Fixed | Read |
| 17 | Carried days weren't marked "to be confirmed", and were missing from the entries download | Fixed | Download: failed first. Page: seen |
| 18 | "Confirmed for 12 people" disappeared with the list | Fixed | Seen |

Found while checking, and fixed: a manager's calendar for 1,000 people was 12 MB (now 50 people a page); confirming a year end took 41 s (17 s); searching on Year end went to another tab; an optional holiday's name was squeezed on a phone; a request turned down said "0 days" (that last one: read, not looked at again).

**Rulings**
- Days a policy has given stay when its settings, or a group, change. HR corrects one person by hand. Only a move, the end of a policy and leaving are worked out again.
- Within one year, once days run short the rest of that year's days in the request are short too.
- A rule is that of the request's first day. A request keeps it.
- HR may answer for anyone in their places, whoever the manager is.

**Left as they are**
- The year-end list doesn't show which days were asked for and refused, as DESIGN section 5 says it would. HR can write their own number of days to carry.
- Undoing a move between policies whose years start in different months leaves days in the other year. HR corrects them.
- After sending a form, the keyboard's place goes back to the top of the page, as elsewhere in Axiom.
- The sum behind a balance is worked out on every page. Fine for 1,000 people (TECH_DEBT 15).
