# PLAN: Field hiring

Status: Approved (owner, 2026-12-31)
Spec: [SPEC.md](SPEC.md). Design: [DESIGN.md](DESIGN.md). Tasks: [TASKS.md](TASKS.md).

## Approach
**Six releases, each useful alone and each with your OK.** Release 23 stays kept for Google Calendar; the numbers don't have to go live in order.

| Release | What changes | Who notices | Way back | Waits for |
|---|---|---|---|---|
| **24. Mandates and people** (A) | Mandates, sheet, recruiters, required fields, exceptions, late | HR, recruiters | Script for recruiters, then redeploy 22 | Your OK on this plan |
| **25. Offers and the end** (A) | Salary parts, off-role, first visit, backed out, figures | HR | Redeploy 24; the script lists off-role people | Release 24 |
| **26. Papers and the audit pack** (B) | Consent, papers, expiry, packs | Candidates, HR | Redeploy 25 | Your lawyer on keeping and sharing papers; room in the database |
| **27. Access, training, first visit** (C) | Accounts by hand, trainers, State Managers | Desks, trainers, State Managers | Redeploy 26 | Names of trainers and desks |
| **28. Agencies, plans, exits** (D) | Agencies sign in, improvement plans, exits from the field | Agencies, State Managers | Script, then redeploy 27 | Outside review; your lawyer on ending a job |
| **29. Access by itself** (E) | Switching without hands | Desks | Switch it off; desks do it again | A look at both systems, its own design, outside review |

Only 24 and 25 are ready to build on your word. The others are designed far enough to know they fit.

## Rules for every task
- Tests first, and seen to fail.
- Today's tests pass **unchanged**. If one needs a change, that is a finding, not an edit.
- Every function behind a mandate page takes the reader first. Reading a mandate or its people any other way is a finding.
- HR's press, a recruiter's and the plan's write through the same functions. No second copy of a check.
- Money, PAN and Aadhaar are sealed before they reach a query, and never in a log line, an error or an export.
- Every opening of something sealed writes its log line first.
- Every new page, action and file joins the two-company test and the role test.
- Nothing outside the spec. No new package. No email or WhatsApp. Made-up people only, in tests and screenshots.

## Files

### Release 24

| New | Does |
|---|---|
| `src/lib/field/reach.ts` | Which mandates are the reader's, in code and in SQL |
| `src/lib/field/stage.ts` | The stage and since when, in SQL; days allowed; late |
| `src/lib/field/mandates.ts` | Make, change, assign, hold, cancel; the list and its numbers |
| `src/lib/field/lists.ts` | States, cities, lenders, agencies; required fields; days |
| `src/lib/field/people.ts` | Add, save, move in, the fields a recruiter may read, same phone |
| `src/lib/field/exceptions.ts` | What can be excepted; ask, answer, "is there one today?" |
| `src/lib/field/import.ts` | Mandates from a sheet |
| Pages in DESIGN section 11, `src/app/console/mandate-actions.ts` | Screens |

| Changed | How |
|---|---|
| `src/lib/{access,session,menu}.ts`, `src/middleware.ts`, `src/app/console/{layout,people-actions}` | The recruiter role: its home, its one menu entry, its own `/my` |
| `src/lib/openings/openings.ts`, `src/lib/plan/inround.ts` | How a mandate is filled, in the one place each already has |
| `src/lib/openings/deciding.ts` | A mandate's person moves in only when complete; a pass needs the picture |
| `src/lib/openings/{apply,referrals,resume}.ts`, `src/app/api/application-files/[id]` | Not public; a recruiter opens a resume of their own people |
| `src/app/console/openings/page.tsx`, `src/lib/home/{lines,limits}.ts` | Mandates listed once; four lines |

### Release 25

| New | Does |
|---|---|
| `src/lib/field/pay.ts` | The two sealed parts; what a letter may use |
| `src/lib/field/visits.ts` | First visit, backed out, replace |
| `src/lib/field/figures.ts` | Funnel, age, conversion |
| `src/lib/people/ours.ts` | "Do we employ them?", in code and in SQL |

Changed: offers and joining (employer, pay), leave, attendance, policies, letters and headcount (each asks `ours`), HR's figures.

### Later
26: `field/{papers,identity,packs}.ts`. 27: `field/{accounts,training,handover}.ts`. 28: `field/agencies.ts`, `exit/improvement.ts`. Their file lists are settled when each begins.

## Interfaces the tasks share

```ts
// field/reach.ts
type Reach = { mandates: "all" } | { assigneeId: string } | { agencyId: string };        // the last from release 28
reachOf(u: SessionUser): Promise<Reach | null>;                                         // null: nothing is theirs
within(r: Reach): Prisma.Sql;                                                           // over "Mandate" m

// field/stage.ts
type Stage = "SOURCING" | "ROUND" | "PAPERS" | "OFFER" | "ACCOUNT" | "TRAINING_ACCESS" | "TRAINING" | "HANDOVER" | "FIRST_VISIT" | "DONE" | "OUT";
stageSql(today: Day): Prisma.Sql;                                                       // stage, round and since, for "Application" a
lateIn(x: { stage: Stage; since: Day; days: DayKind[]; holds: Hold[]; limit: number; until: Day | null; today: Day }): number;   // pure

// field/people.ts
type FieldPerson = { id; name; phone; email; details; stage; since; late; result; reason };   // all that isn't HR's
savePerson(u: SessionUser, mandateId: string, id: string | null, x: PersonInput): Promise<{ id: string; movedIn: Moved | null }>;
missing(d: Details, required: Key[], excepted: Key[]): Key[];                                 // pure
knownPhone(u: SessionUser, phone: string): Promise<{ who: string | null } | null>;            // who: null when not theirs to know

// field/exceptions.ts
type Rule = { is: "TIME"; stage: Stage } | { is: "FIELD"; key: Key } | { is: "PICTURE"; roundId: string } | { is: "PAPER"; id: string } | { is: "TRAINING_DAY"; day: 1 | 2 };
ask(u: SessionUser, applicationId: string, rule: Rule, why: string): Promise<void>;
answer(u: SessionUser, id: string, x: { yes: true; until: Day } | { yes: false; why: string }): Promise<void>;
excepted(applicationIds: string[], today: Day): Promise<Map<string, Rule[]>>;

// field/pay.ts
type Terms = { base: number; variable: number; pf: number | null };                    // rupees a month, whole
type Apart = { tds: number | null; fee: number | null };                               // fee in percent
savePay(v: Viewer, offerId: string, revision: number, x: Terms & Apart): Promise<void>;
termsFor(offerVersionId: string): Promise<Terms>;                                      // the only one letters may call

// field/visits.ts
recordVisit(u: SessionUser, applicationId: string, x: { on: Day; caseNumber: string }): Promise<void>;
backedOut(r: Reach, today: Day): Promise<Gone[]>;  replace(u: SessionUser, applicationId: string): Promise<void>;
```

## Most likely to go wrong

| What | Caught by |
|---|---|
| A recruiter sees one mandate too many | Each role against each page, action, count, search and file, by direct request; reassigned in the middle |
| An old page reads mandates without the gate | A test lists every reader of applications (27 files today) and says which may see a mandate's people |
| Filled is counted two ways | One place in code, one in SQL, compared on the same made-up year |
| Stage and page disagree | Every stage reached by hand and by the plan, read from four places |
| Late on the wrong day | Weekend, holiday, two holds, a hold inside a weekend, midnight in the company's zone |
| Off-role people get leave, or your own people lose it | Everyone who asks for employees is listed; the same people compared before and after |
| TDS reaches a letter | Letter code can't call it; every letter and page the person can open is searched for the made-up amounts |
| 50,000 people make the list slow | Measured in the second task, before any page is built on it |
| Someone is moved in twice, or their password is lost | Two saves at once; the answer names the person even if the page is reloaded |

## Order
Tasks 1 to 10, then release 24 with your OK. Tasks 11 to 17, then release 25 with your OK. Then Part B, starting with its own list of tasks. I build one task after another in this session, with a fresh reviewer before each release, as before.

## Release 26 in detail

Status: Approved (owner, 2026-12-31). Design: [DESIGN-PART-B.md](DESIGN-PART-B.md).

**What changed since this plan was approved:** building and releasing no longer wait for the lawyer or for room. It goes live switched off. Only the switch waits for the lawyer. The room is there: 4.1 GB free on 2026-12-31.

| New | Does |
|---|---|
| `src/lib/field/papers.ts` | The list and who owes what; the yes; add, open, accept, ask again |
| `src/lib/field/identity.ts` | PAN and its fingerprint, the last four, Aadhaar's check digit |
| `src/lib/field/due.ts` | Verification due, expiring, expired |
| `src/lib/field/packs.ts`, `src/app/api/packs/[id]/route.ts` | Pick, check, save, send in parts |
| `src/app/api/papers/route.ts`, `/[id]/route.ts` | The one way in and the one way out |
| `src/components/{CoverPicture,Papers}.tsx`, pages in DESIGN-PART-B section 10 | Screens |

| Changed | How |
|---|---|
| `src/lib/field/{stage,exceptions,rules,lists,mandates}.ts` | The new stage, its exceptions, the switch, verification asked for |
| `src/lib/plan/drafts.ts`, `src/lib/offers/{offers,setup}.ts` | An offer waits for the papers; no joining list for people from a mandate |
| `src/lib/openings/{apply,cleanup}.ts`, `src/lib/retention-server.ts` | What deletes people deletes papers |
| `src/lib/people/photo-clean.ts`, `src/components/redraw.ts` | The most bytes and pixels are given, instead of one size for all |
| `/me`, `/my/documents`, the employee's page, `src/lib/home/lines.ts` | Lead there; what waits |

```ts
// field/papers.ts
type When = "ALWAYS" | "FIELD" | "DRA" | "MANDATE" | "NO";
type PaperAsk = { id: string; name: string; why: string; when: When };                       // aadhaar-front, aadhaar-back, pan, licence, dra and police mean something to the code
owes(list: PaperAsk[], x: { kind: "FIELD" | "CALLING"; dra: boolean; verification: boolean }, excepted: string[]): PaperAsk[];   // pure; the same in SQL for the stage
sayYes(u: SessionUser, applicationId: string, words: string): Promise<void>;                 // only their own; refused when the words have changed
takeBack(u: SessionUser, applicationId: string): Promise<void>;
addPaper(u: SessionUser, applicationId: string, askId: string, f: Checked, x: { issuedOn?: Day; expiresOn?: Day }): Promise<string>;
openPaper(u: SessionUser, id: string): Promise<{ bytes: Uint8Array; type: FileType; name: string } | null>;   // logs first
answerPaper(u: SessionUser, id: string, x: { yes: true } | { yes: false; why: string; delete?: true }): Promise<void>;

// field/identity.ts
savePan(u: SessionUser, applicationId: string, pan: string): Promise<void>;  isAadhaar(text: string): boolean;   // the second is pure

// field/packs.ts
type Pick = { lenderId: string } | { stateId: string } | { applicationId: string };
lookAt(v: Viewer, p: Pick): Promise<{ people: Ready[]; hidden: number; bytes: number; parts: number }>;
makePack(v: Viewer, p: Pick, x: { forWhom: string; onlyComplete: boolean }): Promise<string>;                    // with its log line, in one step
sendPart(v: Viewer, id: string, part: number): Promise<ReadableStream | null>;
```

| Most likely to go wrong | Caught by |
|---|---|
| A whole Aadhaar number gets in by a side door | A made-up one sent through every field, file name, QR code and picture's hidden part, then searched for everywhere |
| Papers left behind by one of the ways a person goes | Every way listed in task 24, each run, rows counted after |
| Switching on moves people back | People at every stage, before and after |
| "Who owes what" differs between code and SQL | Every combination of kind, DRA, verification and exception compared |
| A pack fills the memory and stops the site | Measured with 500 people while others work, before the page is built |
| The cover can't be used on a small phone | Tried at 375 px by touch and keys; a real phone is yours to try |

Order: 18 to 26, one after another. Then release 26, switched off, with your OK.
