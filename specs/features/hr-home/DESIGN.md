# DESIGN: HR home

Status: Approved by the owner, 2026-12-30
Spec: [SPEC.md](SPEC.md) (approved 2026-12-30). Plan: [PLAN.md](PLAN.md). Tasks: [TASKS.md](TASKS.md).

## 1. The idea
**One row, counted once.** Everything that waits is a row: who or what, who has it, since when, late or not, and where to deal with it. The dashboard counts rows. The page behind a number shows the same rows. They can't disagree, because there is only one list.

Nothing is stored for the dashboard or the chart. Both are worked out when asked.

## 2. The menu (Part A)
- `src/lib/menu.ts`, pure: takes what a person may open and the counts, returns sections. The rules in `console/layout.tsx` for who sees which link move there unchanged, so one test can compare every role before and after (AC-A1).
- A count becomes a number beside the link, no longer part of its words. A closed section adds up its numbers.
- **Computer:** each section is a button with `aria-expanded`. The section you are in is open; the others are remembered in the browser (`localStorage`), and work without it.
- **Phone:** a Menu button opens one panel with every section **already open**. That is what makes two presses enough (AC-A2). It is a `<dialog>`: Escape closes it, and focus returns to the button. Sign out and Change password are in it.
- Under eight pages: a plain list, no headings.
- The link you are on is matched by whole path parts. Today `/console/open…` would light up two links.
- **Probation** gets its page, `/console/probation`: the tab of Exits, moved. `/console/exits?tab=probation` leads there, so old links work (D3).

## 3. The dashboard (Part B)

### One list a line
`src/lib/home/lines.ts` holds one entry for each line: its section, its words, its usual limit, and a function that returns rows.

```ts
type Row = { id: string; what: string; detail: string | null; who: string | null; since: Day; late: boolean; lateBy: number; href: string };
type Line = { key: LineKey; section: Section; label: (n: number) => string; limit: number | null; rows: (v: Viewer, f: Places, limit: number) => Promise<Row[]> };
```

- `/console` counts them. `/console/waiting/[line]` lists them, oldest first, in pages of 50, with the same filters.
- **Why a new list and not the pages we have?** Those can't filter by legal entity and department, and each has its own idea of what is open. Twelve pages would each need the filters. Every row still opens the page where the work is done.
- Where a rule exists, the line calls it: `waitingFor`, `fixesFor`, `swapsFor`, `letterAsks`, `probationsDue`, `acceptances`, `listItems`, `deskQuestions`. No rule is written twice.

### What each line means

| Line | Open | Late | Who has it |
|---|---|---|---|
| Applicants to answer | Received: not moved forward, turned down or withdrawn | 5 working days | Whoever created the job |
| Scorecards missing | The interview has ended, not cancelled, no scorecard | 2 working days | The interviewer |
| Jobs with places to fill | Open or paused, fewer joined than places | Past the last day to apply | Whoever created the job |
| Offers to approve | Waiting, and not prepared by the reader | 2 working days | Anyone else who may approve |
| Offers without an answer | Sent | Past the answer-by date | The candidate |
| Documents missing | Accepted, a required document not sent or to be sent again | Joining within 3 working days | The candidate |
| Joining tasks | Not done | Past their date | The task's owner |
| Joiners on hold | On hold | 7 working days since it was set | HR |
| Leave to answer | As HR's leave page | 2 working days | Their manager, or HR |
| Corrections and swaps | As HR's attendance page | 2 working days | Their manager, or HR |
| Probation to decide | Ends within 30 days | Past its end | HR |
| Letters asked for | Waiting | 2 working days | HR |
| Policies not accepted | Waiting or late | As the policy says | The person |
| Items not confirmed | Handed out, not confirmed | 3 working days, as desks count it | The person |
| Questions | Open, **and the reader may read it** | As the kind of question says | Whoever answers it |
| Resignations to answer | Asked | 1 working day | HR |
| Exit tasks | Not done, desks included | Past their date | The task's owner |
| Sign-ins still open | Active after the last day | At once | HR |

- **"Nobody has looked at" is counted as "not answered yet".** Axiom doesn't record who opened an application, and a look isn't an answer.
- **Working days** come from `placeDays`: the holidays of the person's or job's location. Fixed dates stay fixed dates.
- When a hold was set is read from the log, where it already is.

### Whose things
- **People:** through `viewerFor`, HR's own scope only, never themselves. A line needing employee access is absent for HR without it.
- **Hiring:** every HR user sees all jobs today, and still does. FR-B7 narrows people, not jobs.
- Private leave shows its dates and never its kind. A private question isn't in anybody's number unless they may read it.
- **Filters** (legal entity, location, department) sit in the address. An interview or offer from a campus drive has no job with a place; with a filter on, an offer goes by its own places, and a campus interview is left out. The page says so.

### The figures
`src/lib/home/figures.ts`. Each figure opens `/console/figures/[figure]`, the rows behind it, and says how it is worked out.

| Figure | Worked out as |
|---|---|
| Places open | Places less people who joined, for open and paused jobs |
| People joined through hiring | Offers marked joined, by joining date |
| Days to a yes | From the job first opening to a person's first yes; the middle one |
| Offers accepted | Yes, as a share of yes, no and run out |
| Headcount, joined, left, attrition | `moves()`, which the Exits page uses. It learns to filter by location |

- The last 12 months are bars, each with its number, as a list a screen reader can read. No charting package.
- **Places open in a past month is approximate:** we know when a job first opened and last closed, not each pause or change of places. It says so.
- **Funnel:** the job page's own rules (`stepSql`), across jobs. Jobs name their rounds differently, so it counts "Passed round 1, 2, 3". By job, source, or who created the job.

### When something fails
Every line and figure loads by itself (`Promise.allSettled`). One that fails says "Couldn't load this" and the rest stand. Only its key goes to the log.

### The rest
- **Limits:** one row in `Setting`, `home.limits`, changed on Settings by Company Admin only, 0 to 60 days, logged.
- **Download:** `/api/export/home`, checked and logged first. Three sheets: open items, figures, funnel.
- **Overview's test figures** move to the top of Analytics for HR and Company Admin. Colleges, interviewers and viewers keep Overview as it is (D4).
- No migration in Parts A and B. Going back is a redeploy.

## 4. The organisation chart (Part C)

### Data: migration `9i_org_chart`

| Change | Holds |
|---|---|
| `EmployeePhoto` | Employee, type, size, sealed bytes. Its own table, so no list loads it |
| `OrgItem.headId` | A department's head. Departments only; the database refuses others |

Both get the company, the lock and link checks. A photo is deleted when its owner has left, by the hourly clean-up.

### Reading it
`src/lib/people/chart.ts`. One query, `employees_as_of(date)`, then plain code: who is under whom, direct and total. 1,000 people are one read of a few columns, so counts need no second question.

| Reader | People on the chart | Dates |
|---|---|---|
| Works here | Everyone working here today: name, job, department, location, work email, manager, team | Today |
| Company Admin | Everyone | Any |
| HR for some places | Their places, and by name and job only the managers above them | Any |
| HR who works here too | As the first row, and the third for other dates | |

- One type, `ChartPerson`, holds what may be shown. Nothing else is selected, so nothing else can slip out (AC-C3).
- **Joining** on a later date: on the chart from that day. **Left:** gone the day after. Their team stands under "Manager has left".
- The chart is a nested list with buttons. A level opens in place through the address, so it works without scripts and can be shared. More than 50 people under one manager come in pages.

### Pages

| Address | Page |
|---|---|
| `/console/chart`, `/my/chart` | The chart, by manager or department; find; "Show me" |
| `…/chart/people/[id]` | Profile |
| `…/chart/departments/[id]` | Department; for HR also open jobs and joiners |
| `/console/chart/gaps` | Gaps, HR only, with the form for a new manager |
| `/api/photos/[id]` | A photo, after asking whether the reader may see that person |
| `/api/export/chart` | People and managers, logged first |

One set of components; only the address in front differs. The directory links to profiles and shows the manager.

### A new manager for several people
Today a team moves from **one** manager to another (`moveReports`). `giveManager` does it for anyone, those without a manager included. Both use the same code for the rows, the loop check, the version check and the log: all or none. HR can't move themself. A confirmed exit links to it with the team ticked.

### Photos
The browser makes it square, 512 pixels, and a new JPEG, which leaves the location behind. **The server doesn't trust that.** It accepts a real JPEG up to 300 KB, and copies only the parts that make the picture; every other part, location included, is dropped. Anything it can't read is refused.

## 5. Security
- The menu decides nothing: every page and route asks for itself (BR-1).
- **New for everyone who works here: who reports to whom, and a photo if its owner adds one.** Approved as D8 and D9. A review entry before release 20.
- Ids of people appear in profile addresses for the first time for employees. An id opens only what the profile shows; a wrong one, a leaver or another company's gives "not found".
- Every new page, action and download joins the two-company test.

## 6. Speed
Target under 2 seconds with 1,000 people, 200 jobs and 20,000 applicants. The lines run together. Two known slow ones, policies and questions (TECH_DEBT 18, 19), are measured first. If the page misses the target, the figures load after the open items, which come first.

## 7. Not building
Tiles to arrange, a manager's dashboard, dotted lines, drag and drop, saved filters, live updates, a chart package.

## 8. Alternatives rejected
- *Count with separate, faster queries.* Two rules for one number drift apart. Only where measuring shows a need.
- *Keep the chart in its own table.* It would need repairing after every change of manager.
- *An image package on the server.* One more thing to keep safe, for one small picture.
