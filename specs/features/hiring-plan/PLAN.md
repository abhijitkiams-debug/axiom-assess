# PLAN: The hiring plan

Status: Approved by the owner, 2026-12-30
Spec: [SPEC.md](SPEC.md). Design: [DESIGN.md](DESIGN.md). Tasks: [TASKS.md](TASKS.md).

## Approach
**Two releases now, a third when you switch the calendar on.** Each is useful alone.

| Release | What changes | Who notices | Way back |
|---|---|---|---|
| **21. The plan and the moves** (Part A) | A plan for each role, moves by themselves, draft offers, closing, trail | HR; applicants to jobs on a plan | Redeploy 20 |
| **22. Interviews that arrange themselves** (Part B) | Hours, held times, both confirm, didn't come | Interviewers, candidates, HR | Script for held times, then redeploy 21 |
| **23. Google Calendar** | The hold blocks the calendar; invitation with Meet | Interviewers who connect | Switch it off |

Release 23 needs Google Calendar switched on and one test account. It isn't built before that. Reports moves behind these.

## Rules for every task
- Tests first, and seen to fail.
- Today's tests for drives, openings and interviews pass **unchanged** (AC-7). If one needs a change, that is a finding, not an edit. One exception, approved with the design: the usual limit for scorecards becomes one day.
- HR's press and the plan write through the same functions. No second copy of a check.
- Nothing in the plan's code can turn down, rate, approve or send. A test reads its writes and says so.
- No call to an outside service while a lock is held.
- Every new page and action joins the two-company test.
- No new package, no email, no calendar in 21 and 22. Made-up people only.

## Files

| New | Does |
|---|---|
| `src/lib/plan/rules.ts` | Pure: `verdict`, `interviewSays`, the sentences HR reads, checking a plan's rounds |
| `src/lib/plan/plans.ts` | A role's plan: save, copy to a drive, who has no hours |
| `src/lib/plan/run.ts` | Who may move, moving them, the 30-second round |
| `src/lib/plan/waiting.ts` | Who waits for HR in the rounds, and why |
| `src/lib/plan/trail.ts` | What happened to one person, from the log |
| `src/lib/openings/closing.ts` | Filled; the closing page; keeping someone, and adding them elsewhere |
| `src/lib/openings/password.ts` | Choosing a password from the status page |
| `src/lib/interview-proof.ts`, `src/app/api/interview-proof/[id]/` | The picture |
| `src/lib/interview-times/free.ts` | Pure: free times, whom to pick, when an answer is due |
| `src/lib/interview-times/times.ts` | Hold, yes, another time, give back, didn't come |
| `src/lib/interview-times/hours.ts` | An interviewer's hours |
| `src/components/{HiringPlan,InterviewAnswer}.tsx`, pages in DESIGN section 6 | Screens |

| Changed | How |
|---|---|
| `src/instrumentation.ts` | Starts the round |
| `src/lib/engine/attempt.ts` | The score HR sees becomes one function, used by the ranking and the plan |
| `src/lib/openings/deciding.ts` | `moveOne` and `decideInOpening` accept the plan as the one who acts; moving back pauses |
| `src/lib/offers/offers.ts` | The write of a draft, shared with the plan; an untouched draft goes when someone is moved back |
| `src/lib/openings/{openings,apply,cleanup}.ts` | Copies the plan; filled; choosing a password; proof and keeping go when the person goes |
| `src/app/console/drive-actions.ts` | Round settings, their lock, pause |
| `src/lib/interviews-server.ts`, `src/app/console/interview-actions.ts` | Held counts as taken; HR's own time ends the asking |
| `src/lib/exit/exits.ts`, `src/lib/openings/resume.ts`, interview pages | Know "held" |
| `src/lib/home/{lines,limits}.ts`, `src/lib/menu.ts` | Three lines, one count, the scorecard limit |

## Interfaces the tasks share

```ts
// plan/rules.ts (pure)
type Verdict = "move" | "below" | "warning" | "unfinished";
verdict(a: { status: string; score: number | null; warnings: ("PENDING" | "CONFIRMED" | "DISMISSED")[]; purged: boolean } | null, mark: number): Verdict;
interviewSays(s: { recommendation: Recommendation; ratings: Record<string, number> } | null): "move" | "ask" | "none";
type RoundPlan = { order: number; title: string; kind: RoundKind; assessmentId: string | null; mark: number | null; criteria: string[]; minutes: number | null;
  interviewerIds: string[]; proof: boolean; days: number | null; moves: "PLAN" | null };

// engine/attempt.ts
scoreOf(attempt, assessment): number | null;                                   // the number on the results page

// plan/plans.ts
savePlan(actor: Actor, roleId: string, rounds: RoundPlan[]): Promise<void>;
copyPlan(tx: Tx, driveId: string, roleId: string): Promise<number>;             // rounds copied; 0 when the drive has some

// plan/run.ts
const PLAN = "plan";                                                           // who signs
runPlans(now?: Date): Promise<{ moved: number; failed: number }>;              // one company, inside its lock
everyCompanysPlans(): Promise<void>;                                           // what the clock calls

// plan/waiting.ts
WHY: below | warning | ended | changed | interview | picture | offer             // each with its words
waitingInRounds(today: Day, where: Prisma.Sql): Promise<{ people: Waiting[]; filled: Filled[] }>;   // each person once; "past the days" is settled by the caller, who has the calendar

// openings/closing.ts
standing(openingId): Promise<{ joined; offered; undecided; left; kept }>;      // the closing page
answerKeep(whose, yes: boolean): Promise<boolean>;                              // false: they weren't asked
addKept(actor: Actor, applicationId: string, openingId: string): Promise<string>;

// interview-proof.ts
saveProof(u, bookingId, bytes): Promise<string>; proofFor(u, bookingId): Promise<Uint8Array | null>; needsProof(bookingId): Promise<boolean>;

// openings/password.ts
choosePassword(slug: string, code: string, password: string): Promise<"set" | "no">;   // "no" never says why

// interview-times/free.ts (pure)
type Slot = { interviewerId: string; startsAt: Date; minutes: number };
freeTimes(x: { people: Interviewer[]; taken: Win[]; days: DayKind[]; minutes: number; now: Date }, most: number): Slot[];
pick(x: Parameters<typeof freeTimes>[0]): Slot | null;                         // fewest that week, then earliest, then name

// interview-times/times.ts
propose(roundId: string, studentId: string): Promise<"held" | "nobody">;
answer(who: By, bookingId: string, x: { say: "yes"; startsAt: string } | { say: "other"; startsAt: string; to: string }): Promise<Answered>;
type By = { interviewer: string } | { candidate: string };
```

## Most likely to go wrong

| What | Caught by |
|---|---|
| Someone moved twice, or by the plan and HR at once | 100 finishing together; two rounds started together; HR pressing at the same moment |
| The plan undoes HR | Every kind of press by HR, followed by a round of the plan |
| The plan's score isn't the one HR sees | One function; reasoning, mixed and coding tests at the mark and one tenth below |
| Nearly everyone has a warning, so nearly nobody moves | Not a fault, but it would make the plan look idle. Counted on the rehearsal copy, and told to you before release 21 |
| A private link opens an account it shouldn't | An existing account, a colleague's, a used one, one with an offer, a link HR made, another company |
| Two bookings for one time | The database's own rule, tried by plan and by hand at once |
| A yes for a time that has changed | An old page, both pressing in the same second |
| A person is asked and nobody hears | Every way out of asking ends in booked, asked again, or on HR's list |
| Old interviews already overlap, and the update stops | Counted on the rehearsal copy first |

## Order
Tasks 1 to 10, then release 21 with your OK. Tasks 11 to 17, then release 22 with your OK. I build the tasks one after another in this session, with a fresh reviewer before each release, as before.
