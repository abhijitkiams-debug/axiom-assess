# REVIEW: Time and exit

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
