# PLAN: Time and exit

Status: Approved by the owner, 2026-12-28
Spec: [SPEC.md](SPEC.md). Design: [DESIGN.md](DESIGN.md). Tasks: [TASKS.md](TASKS.md).

## Approach
**Four releases, each useful alone.** Numbers carry on from release 11.

| Release | What changes | Who notices | Way back |
|---|---|---|---|
| **12. Leave** (Part A) | Policies, balances, asking, approving, calendar | Everyone with a sign-in, once HR switches a policy on | Redeploy release 11; entries stay stored |
| **13. Probation and exit** (Part B) | Reminders, resigning, checklist, closing access, letters | HR, managers, leavers | Redeploy release 12; leaving dates still work |
| **14. Attendance** (Part C) | Marking, corrections, monthly sheet | Groups HR chooses | Redeploy release 13; marks stay stored |
| **15. Rosters** (Part C) | Weekly rosters, swaps, overtime | Shift teams | Redeploy release 14; people fall back to their pattern |

The order is chosen for risk. The calendar and the balance are pure functions, built and tested before any page. Nothing changes for anyone until HR switches a policy on.

## Rules for every task
- Tests first, and seen to fail.
- Every new table gets a company, the lock and link checks. Every new page, action and route joins the two-company test.
- Days come from the one calendar. Balances come from entries. Neither is worked out anywhere else.
- Amounts are whole hundredths of a day.
- Nobody acts on themselves; every action that decides has a test by direct request.
- No new package. No email. No rupees. Nothing outside the spec.
- Raw queries over locked tables are timed with 1,000 people.
- Made-up people only, in tests and screenshots.

## Files

| New | Does |
|---|---|
| `src/lib/time/calendar.ts` | Pure: what kind of day it is |
| `src/lib/time/setup.ts` | Patterns, holidays, policies, types; first that fits |
| `src/lib/leave/balance.ts` | Pure: grants, shares, lapsing, balance on a date |
| `src/lib/leave/requests.ts` | Ask, answer, cancel, record for someone, recount |
| `src/lib/leave/entries.ts` | Writing entries, the hourly grants, year end |
| `src/lib/leave/import.ts` | Opening balances |
| `src/lib/exit/probation.ts`, `exits.ts`, `letters.ts`, `numbers.ts` | Part B |
| `src/lib/attendance/day.ts` | Pure: marks to a day's state |
| `src/lib/attendance/marks.ts`, `fixes.ts`, `sheet.ts`, `rosters.ts` | Part C |
| `src/app/my/{leave,approvals,calendar,leaving,attendance}/` | Pages for everyone |
| `src/app/console/{leave,exits,attendance}/` | Pages for HR |
| `src/app/api/{leave-files,employee-files}/[id]/`, `api/attendance/mark/` | Routes: files are logged first; marks can be resent |
| `public/attendance-sw.js` | Keeps the Attendance button working offline |

| Changed | How |
|---|---|
| `src/lib/people/groups.ts` | One rule for "who fits", for any date |
| `src/lib/people/changes.ts` | `setLeavingIn`, inside another save |
| `src/lib/people/import.ts` | Undo refuses when someone it added is in use |
| `src/lib/offers/joining.ts`, `letter.ts`, `templates.ts` | Exit tasks; letter purposes and blanks |
| `src/lib/retention-server.ts` | Grants and clean-up each hour |
| `src/app/console/employees/[id]/Panel.tsx` | Leaving starts an exit |
| `next.config.mjs` | Location on one page (release 14) |

## Interfaces the tasks share

```ts
// time/calendar.ts (pure)
type DayKind = { day: Day; work: 0 | 1 | 2; holiday?: string };     // work: halves of a day; 1 is a half day
calendar(x: { patterns: PatternOn[]; holidays: HolidayOn[]; picked: string[]; roster?: RosterOn[] }, from: Day, to: Day): DayKind[];
nthWorkingDayAfter(days: DayKind[], after: Day, n: number): Day;

// time/setup.ts
firstFit(list: "pattern" | "policy" | "attendance", employeeIds: string[], from: Day, to: Day): Promise<Map<string, { from: Day; id: string | null }[]>>;
calendarsOf(employeeIds: string[], from: Day, to: Day): Promise<Map<string, DayKind[]>>;

// leave/balance.ts (pure). Amounts in hundredths of a day.
type EntryKind = "OPENING" | "EARNED" | "GIVEN" | "TAKEN" | "RETURNED" | "CARRIED" | "LAPSED" | "ENCASH" | "CORRECTED" | "LEAVING";
type Entry = { typeId: string; year: string; amount: number; kind: EntryKind; on: Day; lapsesOn: Day | null };
grantsDue(rules: RuleOn[], person: { joinedOn: Day; lastDay: Day | null; worked: (month: string) => number }, upTo: Day): (Entry & { key: string })[];
balanceOn(entries: Entry[], due: Entry[], day: Day): { typeId: string; left: number; lapsing: { amount: number; on: Day }[] }[];
cost(days: DayKind[], x: { from: Day; to: Day; fromHalf: boolean; toHalf: boolean }, countsOff: boolean): { half: { day: Day; part: 1 | 2 }[]; free: DayKind[] };

// leave/requests.ts
ask(v: Viewer, x: LeaveAsk): Promise<string>;                        // one form key, one request
answer(v: Viewer, ids: string[], yes: boolean, why?: string): Promise<{ done: number; refused: { id: string; why: string }[] }>;
cancelLeave(v: Viewer, id: string): Promise<"cancelled" | "asked">;
recount(tx: Tx, actor: Actor, employeeIds: string[], from: Day): Promise<void>;

// exit/exits.ts
type ExitKind = "RESIGNED" | "DISMISSED" | "RETRENCHED" | "CONTRACT_END" | "RETIRED" | "DIED" | "ABSENT";
resign(v: Viewer, x: { lastDay: Day; reason: string; note: string; password: string }): Promise<void>;
confirmExit(v: Viewer, id: string, x: { noticeFrom: Day | null; lastDay: Day; why?: string }): Promise<void>;
closeAccess(v: Viewer, exitId: string): Promise<{ closed: string[]; stillOpen: string[] }>;
wagesDue(kind: ExitKind, lastDay: Day, days: DayKind[]): Day;

// attendance
takeMarks(v: Viewer, marks: { key: string; way: "IN" | "OUT"; at: string; place?: Place }[]): Promise<{ key: string; ok: boolean; why?: string }[]>;
dayState(x: { kind: DayKind; marks: MarkAt[]; leave: Half[]; shift: ShiftOf | null; fix?: Fix }): { state: DayState; minutes: number; why: string };
closeMonth(v: Viewer, entityId: string, month: string): Promise<void>;
```

## Most likely to go wrong for a real person
Each has a test in the task named.

| Case | What should happen | Task |
|---|---|---|
| Half a day on Friday to half a day on Monday, over a holiday | Exactly the halves worked, and the free days named | 2 |
| Someone joins on the 17th, or moves entity mid-year | A fair share; the old balance goes with them | 3, 6 |
| The server was off over New Year | Grants arrive once, for the right year | 6 |
| Two managers answer in the same second | One answer; the other is told | 7 |
| The manager is on leave and leaves no cover | The next manager and HR see it at once | 7 |
| HR adds a holiday people already took as leave | The day goes back to them | 8 |
| An HR user resigns and still has a console account | It closes with the exit | 16 |
| The phone has no signal, then a different person signs in on it | Nobody's mark becomes someone else's | 22 |
| A night shift ends at 6 on the 1st of the month | Its hours belong to the last day of the old month | 23 |

## Approvals needed
Approving this plan covers building and rehearsing on this Mac, and accepts ADR-010. It touches who may see personal records and who can sign in, so each release gets its own security review. I ask again before each one goes live.

## What only you can do
1. **Share your written leave policy**, and say which entity each part is for. Needed by task 10. Until then the suggested one stands in.
2. **Move your people into Axiom and give sign-ins.** Release 12 can go live without it, but nobody can use it.
3. **Ask a labour lawyer to read section 9** of the spec, for each state you have offices in. Before a policy is switched on.
4. **Give me one real file from an attendance machine**, if you have one. Before release 14.

## Risks

| Risk | Answer |
|---|---|
| Wrong days for real people | Pure functions tested first; your policy entered and compared with your sheet for a few people before switching on |
| Leaving is saved by a new path | The same function saves it; every existing test on leaving stays as it is |
| Someone locked out, or a leaver not | Task 16 tests every kind of account, linked and not |
| Test days get slower | The mark takes no shared lock; load test before release 14 with tests running |
| It is large | Each release stands alone. Stop after any of them |
