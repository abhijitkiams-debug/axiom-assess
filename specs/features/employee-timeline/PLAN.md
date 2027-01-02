# The employee timeline: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task by task. Progress is kept in [TASKS.md](TASKS.md).

Status: Approved (owner, 2027-01-02)

**Goal:** Everything that happened to a person here, and every document, in one place, for HR and for the person.

**Architecture:** Two readers put together what is recorded, each in an HR version and an own version with different types. One mark on a dated change, three columns on a file, one letter purpose. No event table.

**Tech stack:** as it is: Next.js 14 server components and actions, Prisma 6, Postgres 18, node:test. No new package.

**Spec:** [SPEC.md](SPEC.md). **Design:** [DESIGN.md](DESIGN.md), with every wording in section 3.

**Release 31.**

## Global constraints
- The person never gets a reason, a recorder, a plan, a correction, a manager's view, a draft, or "ended by the company" (D4, BR-3 to BR-5).
- HR's own record: the own version (DESIGN row 1).
- Managers get no timeline and no documents (BR-1).
- Employment history is not rewritten. Only the promotion mark may change on a row, and every change of it is logged.
- Every file opened is logged first (BR-2). Files are sealed for their own row (ADR-008). 5 MB; PDF, JPG, PNG; 100 a person.
- An added document has no letter number (FR-D3).
- Existing components and tokens. WCAG 2.2 AA, 375 px, keyboard.
- Tests first, and seen to fail. Today's tests pass unchanged; if one needs a change, that is a finding. Made-up people only.
- `src/`, `prisma/` and `public/` are edited with the edit tools, so the spec gate sees it.
- No commit, push or release without the owner's word.

## Review focus
Likeliest to bite, each with its test in the task named:
1. Somebody who left and came back: confirmations and letters go to the right time here (task 2).
2. A promotion corrected to another day after its letter was released: the letter stands alone and stays readable (tasks 2 and 4).
3. A promotion and a new manager saved together: one entry, called a promotion, with the manager under it. Saved apart: two. Job and grade of one promotion saved apart: one (task 2).
4. Something confirmed late in the evening: the day in the company's time zone, not the server's (task 2).
5. An added letter dated before the first day, for somebody brought in with "known from": in order, and it doesn't count as missing (tasks 2 and 3).

## Files

| New | Does |
|---|---|
| `prisma/migrations/9p_story/{migration,undo}.sql` | The columns and rules of DESIGN section 8 |
| `src/lib/people/story.ts` | `storyOf` |
| `src/lib/people/documents.ts` | `documentsOf`, `missingFor`, `addDocument`, `takeOff` |
| `src/components/Timeline.tsx` | The list, for both versions |
| `src/components/Documents.tsx` | The groups, for both versions |

| Changed | Why |
|---|---|
| `src/lib/people/changes.ts` | `promotion` in `changeValues`, kept by `correctChange`; `markPromotion` |
| `src/lib/people/record.ts` | `historyOf` says which groups are promotions |
| `src/lib/offers/letter.ts` | Purpose `PROMOTION`, its blanks and starter, leaving out a line |
| `src/lib/exit/letters.ts` | The promotion letter; a file's real type; the new columns in `lettersOf` |
| `src/app/api/employee-files/{route,[id]/route}.ts` | Adding a document; the real type |
| `src/app/console/employee-actions.ts`, `exit-actions.ts` | `setPromotion`, `removeDocument` |
| `src/app/console/employees/[id]/{page,Panel,Cards}.tsx`, `src/components/ChangeForm.tsx` | The record |
| `src/app/my/page.tsx`, `src/app/my/documents/page.tsx` | The person's pages |
| `src/app/console/offers/templates/page.tsx` | An example name for the new kind; the rest follows from the list |
| `src/components/Papers.tsx` | Goes, once nothing uses it |
| `tests/fixtures/company-rows.ts`, `tests/integration/isolation.test.ts` | The new action and address in the two-company test |

## Interfaces
```ts
// story.ts
export type Doc = { name: string; href: string };
type Base = { day: Day; title: string; lines: string[]; docs: Doc[] };
export type OwnEntry = Base;
export type HrEntry = Base & { about: "work" | "letter"; why: string | null; by: string | null; state: "past" | "planned" | "corrected" | "undone"; changes: { id: string; label: string }[]; promotion: boolean };
export function storyOf(employeeId: string, today: Day, version: "own"): Promise<OwnEntry[]>;
export function storyOf(employeeId: string, today: Day, version: "hr"): Promise<HrEntry[]>;

// documents.ts
export type Group = "joining" | "probation" | "promotions" | "letters" | "leaving" | "papers" | "older";
export type Document = Doc & { id: string; group: Group; day: Day; number: string | null };
export type HrDocument = Document & { seen: boolean; can: ("release" | "remove" | "takeOff")[] };
export const WHAT: Record<"OFFER" | "APPOINTMENT" | "CONFIRMATION" | "PROMOTION" | "OTHER", string>;
export function addDocument(v: Viewer, employeeId: string, x: { what: string; day: Day; name: string; seen: boolean; file: Checked }): Promise<string>;
export function takeOff(v: Viewer, fileId: string, reason: string): Promise<void>;
export function missingFor(p: Person, docs: HrDocument[]): Promise<string[]>;

// changes.ts
changeValues(actor, id, version, x: { values; startsOn; reason; promotion?: boolean })
markPromotion(actor: Actor, id: string, version: number, day: Day, yes: boolean): Promise<void>

// letters.ts
makeLetterFor(v, employeeId, "PROMOTION", x, { promotedOn: Day })
```

## Order
1 to 7, one after another. 1 comes first because every other task needs the columns. 2 and 3 only read, so nothing of today can break before the screens change in 6. Each task ends with its own tests and the type check; the whole suite, the build and the two-company test run in task 7.

## Risks while building
| Risk | Answer |
|---|---|
| The record page is used by many tests and links (`?do=`, `?entry=`) | Those addresses stay. New ones: `?do=promotion&on=`, `?do=add`, `?do=off&file=` |
| Two readers of the same letters drift apart | `storyOf` takes its letters from `documentsOf` |
| Live has no employees to try it on | Made-up people in the rehearsal copy, as for release 30 |
