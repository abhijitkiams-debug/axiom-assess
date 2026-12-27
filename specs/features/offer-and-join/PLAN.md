# PLAN: Offer and join

Status: Approved by the owner, 2026-12-26
Spec: [SPEC.md](SPEC.md). Design: [DESIGN.md](DESIGN.md). Tasks: [TASKS.md](TASKS.md).

## Approach
**Two releases, each useful alone.** Numbers carry on from the HRMS releases.

| Release | What changes | Who notices | Way back |
|---|---|---|---|
| **8. Offers** (Part A) | Make, approve, send and answer an offer | Company Admin, HR with access, people with an offer | Redeploy release 7 **until the first offer is approved**. After that, fix forward |
| **9. Joining** (Part B) | Details, documents, tasks, Joined | The same, and task owners | Redeploy release 8 until the first person joins through it |

## Rules for every task
- Tests first, and seen to fail.
- Every new table gets a company, the lock and link checks. Every new page, action and route joins the two-company test.
- One file decides access: `src/lib/offers/access.ts`.
- One new package, `@cantoo/pdf-lib`. No email. Salary only inside the sealed letter and its sealed inputs. Nothing outside the spec.
- Made-up people and letters only, in tests and screenshots.

## Files

| New | Does |
|---|---|
| `src/lib/offers/terms.ts` | States, terms, checks; no database, so it is quick to test |
| `src/lib/offers/access.ts` | Who may see or act on an offer |
| `src/lib/offers/offers.ts` | Every write to an offer |
| `src/lib/offers/files.ts` | Check, seal, open and delete files |
| `src/lib/offers/pdf.ts` and its worker | Check a PDF, make a letter, add the signature page |
| `src/lib/offers/templates.ts` | Blanks, filling them in, keeping templates |
| `src/lib/offers/joining.ts` | Part B's writes, and Joined |
| `src/app/console/offers/`, `console/joining/`, `me/offer/`, `my/tasks/` | Pages |
| `src/app/api/offer-files/` | Upload and download |

## Interfaces the tasks share

```ts
// terms.ts
type OfferState = "DRAFT" | "WAITING" | "SENT" | "ACCEPTED" | "DECLINED" | "EXPIRED" | "WITHDRAWN" | "JOINED" | "NO_SHOW";
type Terms = { title: string; entityId: string; locationId: string; departmentId: string | null; gradeId: string | null; designationId: string | null;
  costCentreId: string | null; managerId: string | null; employmentType: EmploymentType; joinOn: Day };
stateOn(o: { state: OfferState; answerBy: Day | null }, today: Day): OfferState; // SENT past its day reads EXPIRED

// access.ts
offerSeen(v: Viewer, o: { candidateId: string; entityId: string; locationId: string }): "none" | "full";
offersWhere(v: Viewer): Prisma.Sql;                      // the same rule for lists and counts
mayApprove(v: Viewer, version: { preparedById: string }): boolean;
guardedCandidates(ids: string[]): Promise<Set<string>>;  // behind a sent or accepted offer: section 3's reset rule

// offers.ts: each takes the counter the page was opened with, and throws Refused or Stale
saveDraft, submit, approve, sendBack, extend, revise, withdraw, accept, decline, recordPaper

// files.ts
sealBytes(b: Uint8Array, purpose: string): Buffer;  openBytes(b: Uint8Array, purpose: string): Buffer;
readFile(req: Request, allow: ("pdf" | "jpg" | "png")[]): Promise<Checked | { error: string; status: number }>;

// people/changes.ts, split from what exists
addEmployeeIn(tx: Tx, actor: Actor, x: NewEmployee): Promise<string>;  rehireIn(tx: Tx, actor: Actor, id: string, version: number, x): Promise<void>;

// joining.ts
joined(actor: Actor, offerId: string, x: { number: string; workEmail: string | null; rehireId?: string }): Promise<string>;
```

## Most likely to go wrong for a real person
Each has a test in the task named.

| Case | What should happen | Task |
|---|---|---|
| A name typed as "priya  nair" or with an accent typed differently | Accepted: same letters, case and spacing ignored | 1 |
| HR resets a batch of students, one of whom has an offer | That one is skipped and named; the rest are reset | 7 |
| The last day to answer is today, late at night, on a server in another time zone | Still open until midnight in India | 1 |
| A 5 MB photo from a phone on a slow connection | Clear progress and a retry; nothing half-saved | 12 |
| Someone Joined has a manager who left last week | HR is asked for a new manager, not shown an error | 16 |

## Approvals needed
Approving this plan covers building and rehearsing on this Mac. I ask again before each live release.

## What only you can do
1. **Ask your lawyer** whether a typed name and password is enough to accept. Until then, use signed copies.
2. **Set `SETTINGS_KEY`** on Railway if it is empty, and keep it in your password manager (task 9). I check only whether it is set.
3. Have two people who can approve, and give HR users employee access.
4. Add at least one legal entity and location under Structure.

## Risks

| Risk | Answer |
|---|---|
| A missed reset path opens a salary letter | One shared check; a test lists every place that writes a password and fails on a new one |
| Files crowd the disk | Railway's disk is checked before each release |
| Test-day speed suffers | Load test again before release 8 |
| It grows into payroll | No salary, bank or tax fields; each has its own spec |
