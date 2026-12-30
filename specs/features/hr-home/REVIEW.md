# REVIEW: HR home

## Release 19: menu and dashboard (2026-12-30)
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
