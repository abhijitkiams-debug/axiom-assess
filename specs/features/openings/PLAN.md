# PLAN: Openings

Status: Approved by the owner, 2026-12-28
Spec: [SPEC.md](SPEC.md). Design: [DESIGN.md](DESIGN.md). Tasks: [TASKS.md](TASKS.md).

## Approach
**Two releases, each useful alone.** Numbers carry on from the HRMS releases.

| Release | What changes | Who notices | Way back |
|---|---|---|---|
| **10. Openings** (Part A) | A jobs page, applications, rounds for anyone, interviews without Google | HR, applicants, interviewers | Redeploy release 9 **until the first applicant is moved into a round**. After that, fix forward |
| **11. Referrals and numbers** (Part B) | Employees' links, counts, source, time to hire | HR, employees | Redeploy release 10 |

The order is chosen for risk. The rule for who may open a test is tidied first, with nothing new in it, and proved unchanged. Only then does it learn about applications.

## Rules for every task
- Tests first, and seen to fail.
- Every new table gets a company, the lock and link checks. Every new page, action and route joins the two-company test.
- Emails are compared whole, never by pattern. One function does it.
- The applicant's stage is worked out in one place.
- No new package. No email. No salary field. Nothing outside the spec.
- Made-up people and resumes only, in tests and screenshots.

## Files

| New | Does |
|---|---|
| `src/lib/openings/openings.ts` | Every write to an opening; its state by date |
| `src/lib/openings/apply.ts` | The public door: limits, checks, saving, status link, withdraw |
| `src/lib/openings/applicants.ts` | List, stage, move in, turn down, undo |
| `src/lib/openings/cleanup.ts` | Deletion dates, idle jobs |
| `src/lib/openings/referrals.ts`, `numbers.ts` | Part B |
| `src/app/c/[slug]/jobs/`, `c/[slug]/application/` | Public pages |
| `src/app/api/apply/[slug]/[id]/` | The one public upload |
| `src/app/api/application-files/[id]/` | Resume download, logged first |
| `src/app/console/openings/`, `src/app/my/refer/` | Pages |

| Changed | How |
|---|---|
| `src/lib/drive-access.ts` | Holds the one rule for round 1. `drives-server.ts` and `notify-server.ts` use it |
| `src/app/console/drive-actions.ts` | Reason when stopping someone; openings refused where colleges are edited |
| `src/app/console/interview-actions.ts` | Set, move and cancel without Google |
| `src/middleware.ts` | Lets the one new public address through |
| `src/lib/retention-server.ts` | Runs the new clean-up each hour |

## Interfaces the tasks share

```ts
// drive-access.ts: the one rule. A campus drive: its colleges and role. An opening: moved in and not withdrawn.
type Entry = { id: string; roleId: string; colleges: { collegeId: string }[]; opening: { id: string } | null };
inRound1Where(d: Entry): Prisma.UserWhereInput;
drivesOpenTo(u: { id: string; collegeId: string | null }, roleIds: string[]): Prisma.DriveWhereInput;
notThroughOpening(): Prisma.AttemptWhereInput;       // what College Admins may see

// openings.ts
type OpeningState = "DRAFT" | "OPEN" | "PAUSED" | "CLOSED";
takesApplications(o: { state: OpeningState; lastDay: Day | null }, today: Day): boolean;
saveOpening(actor: Actor, id: string | null, x: OpeningInput): Promise<string>;
setOpeningState(actor: Actor, id: string, to: OpeningState): Promise<void>;   // the first CLOSED fixes the deletion dates

// apply.ts
apply(slug: string, openingId: string, req: Request): Promise<{ link: string } | { error: string; status: number }>;
statusOf(slug: string, code: string): Promise<{ job: string; appliedOn: Day; stage: Stage } | null>;
withdraw(slug: string, code: string): Promise<boolean>;

// applicants.ts
type Stage = "RECEIVED" | "IN_PROGRESS" | "OFFER" | "NOT_GOING_AHEAD" | "WITHDREW";
stageSql: Prisma.Sql;                                 // over an Application a; lists, counts, status page and referrers all use it
type Match = { id: string; found: "new" | "candidate" | "staff" | "no-email" | "same-person"; who?: string; accountId?: string };
matchAccounts(ids: string[]): Promise<Match[]>;
moveIn(actor: Actor, picks: { id: string; confirmedAccountId?: string }[]): Promise<{ moved: SignIn[]; failed: { id: string; why: string }[] }>;
turnDown(actor: Actor, ids: string[], reason: Reason, note?: string): Promise<number>;
undoTurnDown(actor: Actor, ids: string[]): Promise<number>;

// cleanup.ts
purgeApplications(today: Day): Promise<void>;
```

## Most likely to go wrong for a real person
Each has a test in the task named.

| Case | What should happen | Task |
|---|---|---|
| Uploading on a weak phone connection, and pressing Apply again | One application, the same status link, nothing retyped | 5 |
| A resume saved from Google Docs, or an old `.doc` | Google's PDF and Word files are taken. A `.doc` is refused with "Save it as PDF or Word (.docx)" | 5 |
| `meera_j@x.com` applies, and `meeraxj@x.com` already has an account | Two different people, always | 7 |
| A student in a campus drive also applies for a job | Both go on. Their college sees only the campus one | 8 |
| HR turns down the wrong 20 people | One undo brings back all 20, with their status pages | 8 |
| The job closes at midnight in India, on a server in another time zone | Open until midnight in India | 3 |

## Approvals needed
Approving this plan covers building and rehearsing on this Mac. I ask again before each live release.

## What only you can do
1. **Approve the [wrong-person fix](../../bugs/ilike-wildcard-match/BUG.md).** It must be live before release 10.
2. **Tell me your company's public name and short address,** such as `/c/yourcompany/jobs`. Both are typed in Settings after release, and shared links break if the address changes later.
3. **Ask your lawyer to read the consent wording.** I'll draft it in task 5.
4. Add at least one location under Structure, and at least one job role.

## Risks

| Risk | Answer |
|---|---|
| A campus student loses a test, or a stranger gains one | Task 1 changes nothing on purpose and is compared on a copy of live data: same people, ranks and counts |
| The public form is attacked | Design section 4; a security review of its own; damaged and scripted files in the tests |
| Resumes fill the disk and stop tests | Applications stop at 85%, tests carry on |
| Test-day speed suffers | Load test again before release 10, with applications arriving |
| The upload workers are kept busy by applicants | Measured in the same load test, while someone signs a letter |
| It is large | Release 10 can go live without Part B |
