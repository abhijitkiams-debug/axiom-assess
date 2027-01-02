# DESIGN: Easy to use (releases 37 and 38)

Status: Approved by the owner, 2027-01-02 ("Approve and build"), including the two wider doors: the Settings list for whoever has an entry in it, and an Inbox for recruiters

## 1. The idea

**One table of pages, and one list of what waits.** The menu, Settings, search and New are four views of the same table. The Inbox is the lists of today put together. No page's own check on who may open it is touched. (ADR-020)

**No database change. No new package.** The drawn icons come from `lucide-react`, which is already installed and used nowhere.

## 2. One table of pages: `src/lib/pages.ts`

Each entry: address, name, icon, where it stands (a menu section, a Settings group, New, or search only), other words it is found by, and who may open it. That last part moves over from `menuFor` and uses the same helpers as the pages (`sees`, `manages`, `isHiringAdmin`, the employee grant).

- **The menu, Settings and New** are this table, filtered. `menuFor` goes.
- **Old names** ("My record", "Approvals", "To send", "Pilot requests") are among the other words (BR-3).
- **Things to do** ("Apply for leave", "Refer someone", "Leaving") are entries that lead to the page where it is done.
- It only shows the way. Every page still asks for itself (BR-1).

**What keeps it honest (AC-2).** One test walks every `page.tsx`: each is in the table, or is named as one reached from another, such as one employee's page. A second opens every entry as every role, company-made ones too: what the table offers must open, and what it leaves out must not. The role tests already keep a list of who opens what, so the two are compared.

## 3. The frame

One frame for both sides, in place of today's two: menu on the left, a bar at the top with search, New and the person; on a phone, the bar at the bottom.

| Part | How |
|---|---|
| Menu, HR | Home, Inbox, My interviews; then the owner's sections, without setup pages; Settings at the foot. Under eight entries, no headings, as today |
| Menu, employee | My profile, Inbox, Time and leave, Documents, People, Help; My team and My desk for those who have them |
| Time and leave | Opens attendance, leave, roster or calendar, whichever they have first. The others are tabs at the top of those pages. People is the directory and the chart the same way; My team is the team, its attendance and its roster |
| The person | Face or initials. My profile, password, calendar, sign out; "My work" and "HR" for somebody with both |
| Phone | Employee: Profile, Inbox, Time, People, More (Home takes Profile's place in release 38). HR: Home, Inbox, People, Hiring, More. Fewer entries: only what the person has. More opens the whole menu |

**Leaves the menu for Settings:** Structure, Groups, Desks, Subjects, Organisations, Users, Pilot requests, Agent.

**The attendance page** is the only one where the browser may ask where you are. Every link to and from it loads the page afresh. That rule moves from `MyNav` into the one link the frame uses, with a test.

## 4. Search

- `POST /api/search`, signed in, at least two letters, at most 80. By POST, so that names and emails don't end up in the server's address log.
- **Pages and things to do** are matched in the browser, from the entries this person has, so they appear at once.
- **Records** come from the server 200 ms after the last key, five of each kind, with "All results" leading to the list. An answer that arrives late for older words is dropped.

| Kind | Found by | Limited by |
|---|---|---|
| Employees, for who looks after some | Name, number, work email | `peopleWhere`, as their list. Those who left are marked |
| Colleagues, for everyone who works here | What the directory searches today | `listDirectory`; leads to their card in the organisation chart, where the directory's own rows lead. Somebody HR for one place may look up elsewhere comes from here, once |
| Candidates | What their list searches today, a phone number too | `listCandidates`; students through `sightOf` |
| People under mandates | Name | `within(reachOf())`, as the mandate's page |
| Jobs, mandates, drives | Title; a mandate's number | `openingsOf`, `within`, `drivesIn` |

Questions, harassment cases, papers and private details aren't asked about at all, so they can't slip out (BR-4). A list that fails shows "couldn't be searched" and the others still answer.

**Speed.** 1,000 employees and 10,000 candidates are small enough to read through, so I expect no index is needed. Task 1 measures this first. If it takes more than half a second, I stop and ask before adding an index, since that would be a database change.

## 5. Inbox

One component at two addresses, `/console/inbox` and `/my/inbox`, since each side has its own door. Same content at both.

**Two views, and this is the one place the spec needed a reading.** It says "everything that waits for you", and also "what the dashboard and every count hold, no more and no less". They differ: the dashboard also holds what waits for others, such as a policy a colleague hasn't accepted.

- **For you:** exactly what today's counts add up to. The number on Inbox is this.
- **All open:** the dashboard's lines, with whom each waits for. Only for those who have a dashboard.

**For you** is made in `src/lib/inbox.ts` from the functions that count today: leave, corrections, swaps, offers, resignations, letters, probation views, team members who resigned, joining and exit tasks, items to confirm, rosters, policies, help replies, desk work, interview times, messages to send. Offers and resignations, which only give a number today, give their rows. Somebody who is both HR and an employee sees each thing once.

- **Order:** late first, then longest waiting. By kind if chosen; kept in the address. 50 a page.
- **Answered there:** leave, corrections, swaps, items received. The same server actions as today, so rules and log are the same. A no to leave, a correction or a swap asks why, as today. By kind, leave shows today's list with its ticks, notes and who else is away.
- **Opens its page:** the rest. An offer is never approved from a line, since it has to be read.
- **Already answered by somebody else:** the action says so, and the line goes.
- **A kind that can't be read** is said, and the others stand. The count then leaves it out.

Approvals, My tasks and both To send pages stay at their addresses.

## 6. Settings

`/console/settings` becomes the list of groups, with its own search, for everybody with at least one entry. What may be changed doesn't grow: each page keeps its own check.

| Group | Pages |
|---|---|
| Company | Company, branding, legal entities and places (Structure), pilot requests |
| People | Groups, desks, employee papers, dashboard limits |
| Hiring | Job roles, application form, mandates, organisations |
| Time and leave | Attendance, leave, opening balances |
| Joining and exit | Joining, exits |
| Letters | Templates |
| Tests | Subjects, AI, proctoring data |
| Agent | The Agent |
| Users and roles | Users, roles |
| Connections | Email, Google and other links |
| Log | The log |

- Today's one long page is cut into pages under `/console/settings/…`, each form unchanged. Those stay the Company Admin's.
- **The Agent keeps its address.** Who answers for it and its words for candidates move onto that page, for the Company Admin only.
- **Old links work:** the groups keep the names that links point at, such as `#agent`. Coming back from Google leads to Connections.
- The help text of today goes to the page it is about.

## 7. Release 38: the pages

- **HR's home:** five from For you, filled up with late ones from All open; today (away, joining, interviews, last days); then the figures with their filters. Away shows who, never why. The funnel without figures isn't drawn. Without a location, employees or a leave policy, the three first steps stand there instead, each only for who may do it.
- **The employee's home** takes `/my`; the profile moves to `/my/profile`. Links into the old page go on to the new one. Attendance's button leads to its page, where one more press marks it. Who is away follows the team calendar's own rule.
- **Lists:** the filter forms of today send themselves as something is chosen and show as chips. Without JavaScript the button is still there. Bulk tools and deleting as in FR-15. Empty columns are worked out from the rows shown.
- **Faces:** the `Face` of release 36, loaded as they scroll into view. Initials where the reader may not see the photo.

## 8. Look

Axiom's colours and type. The bar is white, the menu stays dark. Lines, not boxes in boxes. Press areas of at least 44 px on a phone. Search is a dialog with a labelled field and a list one moves through with the arrows; Escape closes it and gives the focus back. The result count is read out. While it looks, the old results stay. Loading, empty, failed and saved are drawn for each new part.

## 9. What can go wrong

| Risk | Answer |
|---|---|
| The menu offers a page that refuses, or hides one that opens | The two tests of section 2 |
| Every page does more work, with both sides' counts | Counts are read at the same time and once per request. Measured against release 36. Home may not be slower (AC-6), no other page by more than a tenth |
| People can't find what moved | Old names in search, every old address works |
| Location stops working on attendance | The full-load rule and its test; a browser check on a phone's size |
| Release 37 has to be undone | No database change, so the old release simply runs again |

## 10. Not done

No recent searches, no arranging of the menu, no search inside letters or files, no approving of several kinds at once.
