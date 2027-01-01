# The agent chases: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task by task. Progress is kept in [TASKS.md](TASKS.md).

Status: Approved (owner, 2027-01-01)

**Goal:** Axiom writes the day's follow-ups for 15 kinds of waiting work, and a person sends each from their own WhatsApp.

**Architecture:** A daily run reads the dashboard's lines as a reader who sees everyone, looks up who must act and who tells them, and keeps asks and messages without text. Pages make the words from what is still open; a redirect opens WhatsApp.

**Tech stack:** as it is: Next.js 14 server actions, Prisma 6, Postgres 18, node:test. No new package.

**Spec:** [SPEC.md](SPEC.md). **Design:** [DESIGN.md](DESIGN.md), with every wording in section 3.

**Release 30.** Numbers 23 and 27 to 29 stay kept for what they were promised to.

## Global constraints
- 9:00 in the company's time zone. Again after 2 working days; 5 after "away". 3 sent messages at most; interview times once. 20 messages on a list. Kept 90 days after it ended.
- Off when it goes live; each kind off until switched on. The four candidate kinds need the lawyer's yes first.
- The agent writes to `AgentAsk`, `AgentMessage` and its settings, under its own name (BR-1, BR-6). Writing anywhere else is a finding.
- It takes what is open from the dashboard's lines and keeps no rule of its own for it (FR-A1).
- Silence closes nothing (BR-3). No figure, letter, probation or exit page reads the agent's tables (BR-4): a test lists who does.
- No text, name or number in those two tables, in a log line, or in an error.
- Every function behind a page takes the reader first.
- Tests first, and seen to fail. Today's tests pass unchanged; if one needs a change, that is a finding.
- `src/`, `prisma/` and `public/` are edited with the edit tools, so the spec gate sees it.
- Private questions and harassment contacts are never read. No email. Made-up people only.
- No commit, push or release without the owner's word.

## Files

| New | Does |
|---|---|
| `prisma/migrations/9o_agent/{migration,undo}.sql` | Three tables, the lock, the unique rules |
| `src/lib/agent/words.ts` | The 15 kinds: from when, words, page; the text and the WhatsApp address. Pure |
| `src/lib/agent/who.ts` | Who must act on a line's rows, and who tells them |
| `src/lib/agent/run.ts` | The day's run, and the clock |
| `src/lib/agent/list.ts` | A sender's list, opening, and what they say became of it |
| `src/lib/agent/desk.ts` | The Agent page: what waits, switches, Stop, log, figures |
| `src/lib/agent/setup.ts` | Settings, the two people, the candidate words; a person's own number and "no reminders"; the purge |
| `src/app/api/reminders/[id]/open/route.ts` | Checks again, then sends the browser on |
| `src/app/my/to-send/page.tsx`, `src/app/console/to-send/page.tsx`, `src/components/ToSend.tsx` | One list, two places |
| `src/app/console/agent/page.tsx`, `src/app/agent-actions.ts`, `src/components/Reminders.tsx` | The Agent page, actions, the card on My record |

| Changed | How |
|---|---|
| `prisma/schema.prisma` | The three tables |
| `src/lib/home/lines.ts` | Exports a reader who sees everyone, and the kinds' names. No line changes, unless task 2 finds the list too slow |
| `src/instrumentation.ts`, `src/lib/retention-server.ts` | The clock; the purge |
| `src/lib/openings/apply.ts` and the job page, `src/lib/field/papers.ts` | One more sentence, once agreed |
| `src/lib/menu.ts`, `src/app/console/layout.tsx`, `src/app/my/layout.tsx`, `src/middleware.ts` | To send, with its count; Agent; a recruiter's way to their list |
| `src/app/console/settings/page.tsx`, `src/app/my/page.tsx`, `src/app/me/profile/page.tsx`, `src/app/console/Dashboard.tsx` | One card each; one line on the dashboard |

## Interfaces the tasks share

**As built (2027-01-01), where it differs:** switches, Stop, `mayAgent`, `answeredBy` and the candidate words are in `agent/setup.ts`. `Asked` also holds the employee, the job and whether the person is staff. `agent/reminders.ts` is a file of its own: a person's number, no reminders, and the purge. `openFor` can also say "unread" when a line couldn't be read. The code is the reference.

```ts
// agent/words.ts
type Kind = "documents" | "unanswered" | "joining" | "policies" | "items" | "exits" | "signins" | "times" | "scorecards" | "nobody" | "jobs" | "mandates" | "stages" | "verifications" | "expiring";   // each a LineKey
const KINDS: Record<Kind, { most: 1 | 3; candidates: boolean; field: boolean }>;
ripe(kind: Kind, row: Row, today: Day): "no" | "ask" | "over";                    // over: too late to ask, such as an offer past its date
type Open = { kind: Kind; one: boolean; day: Day; to: "STAFF" | "DESK" | "CANDIDATE" };
words(open: Open[]): string[];   pageOf(open: Open[], to: { candidate: boolean; console: boolean }): string;

firstName(name: string): string;
textOf(x: { to: string; from: string; company: string; candidate: boolean; words: string[]; n: number; url: string }): string;
whatsapp(text: string, number: string | null): string;   digits(typed: string): string | null;       // null: no country code

// agent/who.ts
type Why = "OWN" | "NO_SIGNIN" | "NO_REMINDERS" | "NO_CONSENT" | "NO_PAGE" | "OVER";
type Asked = { row: Row; kind: Kind; ref: string; userId: string | null; senderId: string | null; place: string | null; why: Why | null };   // why: straight to the accountable person
whoFor(kind: Kind, rows: Row[], today: Day): Promise<Asked[]>;
everyone(today: Day): Viewer;                                                      // sees all, is nobody

// agent/run.ts
stillOpen(kinds: Kind[], today: Day): Promise<Map<Kind, Asked[] | null>>;          // null: the line failed
runAgent(now?: Date): Promise<{ wrote: number; closed: number; failed: Kind[] } | null>;   // null: not due, off, or nobody answers for it
everyCompanysAgent(): Promise<void>;

// agent/list.ts
type Card = { id: string; to: string; nth: 1 | 2 | 3; before: Day | null; text: string; things: { id: string; words: string }[]; direct: boolean };
toSend(u: SessionUser): Promise<{ cards: Card[]; behind: number; gone: number }>;
countToSend(userId: string): Promise<number>;
openFor(u: SessionUser, id: string): Promise<{ url: string } | "gone" | null>;     // null: not theirs
said(u: SessionUser, id: string, what: "SENT" | "TOLD" | "AWAY" | { wrong: string[] }): Promise<void>;

// agent/desk.ts
mayAgent(u: SessionUser): Promise<"no" | "sees" | "sends">;
agentPage(u: SessionUser): Promise<AgentPage>;   switchKind(u: SessionUser, kind: Kind, on: boolean): Promise<void>;
start(u: SessionUser): Promise<void>;   stop(u: SessionUser): Promise<void>;
giveBack(u: SessionUser, id: string): Promise<void>;   askAgain(u: SessionUser, askId: string): Promise<void>;
```

## Review focus
What a person would trip over, and what the spec doesn't spell out. Each has a test in the task named.
1. Somebody changes manager while a message waits: the old manager can no longer see them, so the card goes and the new manager gets one (task 6).
2. A candidate joins while a message waits: from then on they count as working here, and the job's owner has nothing to send (task 6).
3. The accountable person loses their rights or leaves, with the agent on: the stand-in takes over; if neither can, nothing is written and the page says so (task 5).
4. Two people share a first name, or a name holds `&`, `#`, an emoji or another script: the WhatsApp text arrives whole (task 3).
5. The company's time zone or its web address is changed on a day it already ran: no second run, and the new address in every open card (task 5).

## Most likely to go wrong

| What | Caught by |
|---|---|
| The agent asks somebody the dashboard doesn't name | Every kind: the person found against the line's own "who" |
| A line fails and everything in it counts as done | A line made to fail in a test: nothing closes |
| A manager sees a number that wasn't allowed | Page, redirect and action searched for a made-up number, for every role |
| An exit shows through | Every text of an exit task compared with a joining task's: the same |
| Two runs write twice | Two at once, on two connections, 20 times |
| The list is slow | Measured in task 2, before any screen |

## Order
Tasks 1 to 10, then release 30 with your OK. I build them one after another in this session, as with the releases before, with a fresh reviewer before the release.
