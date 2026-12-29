# PLAN: Run the day

Status: Approved by the owner, 2026-12-29
Spec: [SPEC.md](SPEC.md). Design: [DESIGN.md](DESIGN.md). Tasks: [TASKS.md](TASKS.md).

## Approach
**Four releases, each useful alone.** Numbers carry on from release 15.

| Release | What changes | Who notices | Way back |
|---|---|---|---|
| **16. Policies and letters** | Publish, accept, ask for a letter, issue several | Everyone with a sign-in, once HR publishes | Redeploy release 15 after retiring *On request* templates |
| **17. Assets** | Desks, items, handing out and back, exits | Desks, and whoever holds something | Redeploy release 16 after giving desk tasks to HR |
| **18. Helpdesk** | Ask, answer, hand on, clock | Everyone, once a desk has a kind of question | Redeploy release 17 |
| **19. Reports** | Numbers with their lists, saved reports | HR | Redeploy release 18 |

Nothing changes for anyone until HR publishes a policy or sets up a desk.

## Rules for every task
- Tests first, and seen to fail.
- Every new table gets a company, the lock and link checks. Every new page, action and route joins the two-company test.
- Whose policy, whose item, how late: worked out in one place, never stored twice.
- Nobody acts on themselves; every action that decides has a test by direct request.
- Every decision leaves one log entry (BR-6), and no log entry holds words from a question.
- No new package. No email. No money. Nothing outside the spec.
- Raw queries over locked tables are timed with 1,000 people.
- Made-up people only, in tests and screenshots.

## Files

| New | Does |
|---|---|
| `src/lib/policies/due.ts` | Pure: is it theirs, by when, late or not |
| `src/lib/policies/policies.ts` | Drafts, publishing, accepting, paper copies, who has accepted |
| `src/lib/exit/requests.ts` | Asking for a letter, answering, several at once |
| `src/lib/desks/desks.ts` | Desks, members, `deskFor` |
| `src/lib/desks/line.ts` | Pure: what may follow what in an item's line |
| `src/lib/desks/assets.ts`, `asset-import.ts` | Items, entries, lists; the file |
| `src/lib/desks/clock.ts` | Pure: due day, with waiting and holidays |
| `src/lib/desks/questions.ts` | Asking, answering, handing on, closing, clearing |
| `src/lib/reports/{rows,saved}.ts` | One function a report; saved filters |
| `src/app/my/{documents,help,desk}/`, `src/app/console/{policies,letters,assets,desks,reports}/` | Pages |
| `src/app/api/{policy-files,question-files}/[id]/`, `api/questions/`, `api/export/{assets,policies,report}/` | Files and downloads, checked and logged first |

What changes in existing files is in DESIGN section 10.

## Interfaces the tasks share

```ts
// policies/due.ts (pure)
type VersionOn = { id: string; n: number; startsOn: Day; mustAccept: boolean; days: number; again: boolean };
standing(x: { versions: VersionOn[]; inGroup: (d: Day) => boolean; joinedOn: Day; onLeave: (d: Day) => boolean; accepted: { versionId: string; on: Day }[] }, today: Day):
  { applies: boolean; version: string | null; state: "accepted" | "waiting" | "late" | "none"; due: Day | null };

// policies/policies.ts
publish(actor: Actor, draftId: string): Promise<{ reaches: number }>;
accept(v: Viewer, versionId: string, password: string): Promise<void>;           // refused when a newer one is out
recordPaper(v: Viewer, employeeId: string, versionId: string, on: Day, scan: Checked): Promise<void>;
acceptances(v: Viewer, x: { policyId?: string; late?: boolean }): Promise<AcceptRow[]>;
policiesFor(v: Viewer, words?: string): Promise<MyPolicy[]>;                     // also used by the helpdesk

// exit/requests.ts
askLetter(v: Viewer, templateId: string, forWhom: string): Promise<string>;
answerLetter(v: Viewer, id: string, x: { yes: true; typed: Typed } | { yes: false; why: string }): Promise<void>;
issueMany(v: Viewer, x: { templateId: string; ids: string[]; typed: Typed }): Promise<{ made: string[]; left: { id: string; why: string }[] }>;

// desks/desks.ts
deskFor(v: Viewer, deskId: string): Promise<{ desk: Desk; lead: boolean; member: boolean; items: boolean } | null>;

// desks/line.ts (pure)
type AssetState = "STOCK" | "WITH" | "NOT_RECEIVED" | "REPAIR" | "LOST" | "RETIRED";
type Step = "ADDED" | "GIVEN" | "CONFIRMED" | "NOT_RECEIVED" | "DAMAGED" | "RETURNED" | "LOST" | "FOUND" | "REPAIR" | "REPAIRED" | "RETIRED";
next(now: { state: AssetState; holderId: string | null; on: Day } | null, step: Step, x: { holderId?: string; on: Day }): { state: AssetState; holderId: string | null } | { why: string };

// desks/assets.ts
record(v: Viewer, assetId: string, seq: number, step: Step, x: StepInput): Promise<void>;   // seq: the entry the page showed; stale is refused
heldBy(employeeIds: string[], on?: Day): Promise<Map<string, Held[]>>;                       // used by exits, records and reports

// desks/clock.ts (pure)
dueDay(x: { asked: Day; n: number; days: DayKind[]; waits: { from: Day; to: Day | null }[] }): Day | null;   // null while it waits for the person

// desks/questions.ts
ask(v: Viewer, x: Ask, files: Checked[]): Promise<string>;                        // one form key, one question
questionFor(v: Viewer, id: string): Promise<QuestionView | null>;                 // as asker, answerer, lead or desk; notes only for the desk
say(v: Viewer, id: string, x: { text: string; note: boolean; then?: "WAIT" | "CLOSE" }, files: Checked[]): Promise<void>;
handOn(v: Viewer, id: string, to: { employeeId: string } | { kindId: string }, why: string): Promise<void>;

// reports/rows.ts
type Filters = { period: Period; entity?: string; location?: string; department?: string; grade?: string; type?: string };
report(v: Viewer, which: ReportId, f: Filters, today: Day): Promise<{ rows: ReportRow[]; unit: "people" | "days"; says: string }>;
```

## Most likely to go wrong for a real person
Each has a test in the task named.

| Case | What should happen | Task |
|---|---|---|
| A new version goes out while someone reads the old one | They are told, and shown the new one | 3 |
| Someone comes back after three months of leave | Not late on the first morning | 2 |
| Someone joins the group today | Today's date counts, not the day it was published | 2 |
| Two hundred letters, and one person has no designation | 199 right letters and one name with the reason | 6 |
| Two people hand out one laptop in the same second | One succeeds | 9 |
| A phone is given to someone who resigned yesterday | It is on the exit | 12 |
| The laptop comes back a week after the last day | It can still be recorded | 12 |
| Someone in IT asks IT a question | They never see the desk's notes on it | 16 |
| The lead is on leave, or is the one asking | A private question isn't stuck, and nobody else reads it | 16 |
| A holiday is added after the question was asked | The due day moves | 15 |
| Someone moved department last month | Counted where they were on each day | 20 |

## Approvals needed
Approving this plan covers building and rehearsing on this Mac, and accepts ADR-011. Release 17 adds a second kind of access and release 18 holds private words, so each gets its own security review. I ask again before each release goes live.

## What only you can do
1. **Move your people into Axiom and give sign-ins.** Nothing here helps without it.
2. **Name your desks and their leads.** Before release 17. Until then HR, IT and Admin stand in.
3. **Share your asset sheet**, or its headings. Before release 17.
4. **Say who to contact about harassment**, to show on the Help page. Before release 18.
5. **Send the harassment spec to your lawyer now.** It is release 20 and waits for that.
6. **Ask your lawyer** whether a private *Grievance* kind answers the grievance-committee rule (spec section 14).

## Risks

| Risk | Answer |
|---|---|
| Desk access opens more than it should | One function, tested for every role on every page and action; two reviews |
| Private words leak through a count, log, search or download | A test that puts a marker word in a private question and looks for it everywhere |
| Every page gets slower with more counts | `/my` is timed before and after each release |
| Changing letters or exits breaks what works | Their existing tests stay as they are |
| It is large | Each release stands alone. Stop after any of them |
