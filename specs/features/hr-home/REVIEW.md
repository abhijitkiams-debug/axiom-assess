# REVIEW: HR home

## Release 19: menu and dashboard (live 2026-12-30)
Two independent reviews of the finished work: code and security. No critical finding, one high. The fixes were reviewed by nobody but the author.

Proof: **failed first** = its test was seen to fail before the fix. **Read** = no test shows it. **Browser** = seen in a browser.

| # | Finding | Outcome | Proof |
|---|---|---|---|
| 1 | High: approved leave someone asks to take back was late at once, counted from when the leave was first asked for | Fixed: it waits from the day they asked to take it back | Failed first |
| 2 | A swap waited from when it was proposed, not from when the colleague agreed | Fixed; without a log line it still counts from the proposal | Failed first |
| 3 | With a limit over a month, someone joining later than that was late with their documents | Fixed: looks 120 days ahead, past the longest limit | Failed first |
| 4 | "Nothing is late" stood there although a line had failed | Fixed: says that some items couldn't load | Read |
| 5 | A new company saw an empty page | Fixed: says what to do first, with links | Read |
| 6 | A funnel step no job at that place has gave "page not found" | Fixed: an empty list | Browser |
| 7 | One failed funnel failed the whole download | Fixed: that sheet says it couldn't load | Read |
| 8 | Turning a tablet with the phone menu open left the page stuck under a hidden menu | Fixed: it closes | Browser |
| 9 | Two copies of the same month name | One | Tests of both pages |
| 10 | Security, low: an employee who had referred someone was invited to approve that person's offer, which is then refused | Fixed: not counted for them | Failed first |
| 11 | Security, low: a private question of a desk one belongs to went into the spreadsheet | Fixed: the file says how many were left out | Failed first |
| 12 | The author, against the spec: a line didn't say how old its oldest item is (FR-B1) | Fixed | Failed first |

**Left as they are**
- Applicants whom the reader referred count among "applicants to answer" (security, low). It says what waits; the answer itself is refused.
- "Days to a yes" names the person to all HR (security, low). The job's page shows the same.
- The number beside Offers in the menu still counts an offer of someone the reader referred. Older than this change; follow-up.
- HR for some places still sees every job, as on the Openings page.
- Past months of "Places open" are approximate, and the page says so: Axiom doesn't keep each pause or change of places.

## Release 20: organisation chart (live 2026-12-30)
Two independent reviews of the finished work: code and security. No critical finding, three important. The fixes were reviewed by nobody but the author.

Proof as above.

| # | Finding | Outcome | Proof |
|---|---|---|---|
| 1 | Important, security: on another date, HR for one place saw the job and manager that day of managers outside it, so also a planned promotion or move | Fixed: on another date such a manager is a name only, and the way up ends there | Failed first |
| 2 | Important: a manager who had left once and come back counted as leaving | Fixed: only an exit from their present time here counts | Failed first |
| 3 | Important: someone whose next manager is already planned stayed in Gaps | Fixed: not a gap | Failed first |
| 4 | Space did nothing on the button that opens a team | Fixed: it is a link, and says so | Browser |
| 5 | The directory named a manager who has left | Fixed | Failed first |
| 6 | The answer vanished when the last gap was closed | Fixed | Browser |
| 7 | "3 people have a new manager" also counted those who had that manager already | Fixed: says how many moved, from when, and how many already did | Failed first |
| 8 | Structure showed a head who has left | Fixed: same source as the chart | Read |
| 9 | A manager on notice without a last day yet wasn't in Gaps | Fixed | Failed first |
| 10 | "Move the whole team" led nowhere for HR who is that manager | Fixed: not offered | Failed first |
| 11 | Security, low: no limit on downloads | Fixed: 10 a minute | Browser |
| 12 | Security, low: a photo could be made to keep every screen that shows it busy | Fixed: at most 20 scans | Failed first |
| 13 | The author: the chart stayed closed when one person without a manager stood beside the top person | Fixed: opens at whoever has the most people | Failed first |

**Left as they are**
- Every photo checks its reader again (security, low): 50 at once take 0.3 s.
- Who heads a department shows also to HR who don't look after that person: whom to go to is for everyone (D10).
- After a photo is changed, a page already open shows the old one until it is loaded again.
- On a phone a green answer can break inside a date ("2 | 027"). The shared message box breaks anywhere, for long links; older than this change, follow-up.

**Decided while building**
- Heads have no history, so they show for today only.
- "Joined on" shows to the person, those above them and HR for their place, not to every colleague.
- The sheet has no employee number. Employees may download too, for today only.
