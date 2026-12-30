# PLAN: HR home

Status: Approved by the owner, 2026-12-30
Spec: [SPEC.md](SPEC.md). Design: [DESIGN.md](DESIGN.md). Tasks: [TASKS.md](TASKS.md).

## Approach
**Two releases, each useful alone.**

| Release | What changes | Who notices | Way back |
|---|---|---|---|
| **19. Menu and dashboard** | Sections, Menu button, dashboard, probation's own page | Everyone who uses the console | Redeploy release 18; no migration |
| **20. Organisation chart** | Chart, profiles, departments, gaps, photos | Everyone with a sign-in | Redeploy release 19; the new table and column can stay |

Reports, approved in run-the-day as release 19, becomes 21.

## Rules for every task
- Tests first, and seen to fail.
- A number is the length of its list. No count has a query of its own.
- Rules that exist are called, not copied.
- Every new page, action and route joins the two-company test, and is tried as every role.
- No new package, no email, no new address for an old page.
- Made-up people only, in tests and screenshots.

## Files

| New | Does |
|---|---|
| `src/lib/menu.ts` | Pure: who sees which link, in which section |
| `src/components/Menu.tsx` | Sections on a computer, the panel on a phone; takes the place of the two lists in `Sidebar.tsx` |
| `src/lib/home/late.ts` | Pure: late or not, by how many working days |
| `src/lib/home/lines.ts` | One function for each line |
| `src/lib/home/figures.ts` | Figures and funnel, with their rows |
| `src/lib/home/limits.ts` | The days, and changing them |
| `src/app/console/{waiting/[line],figures/[figure],probation}/`, `src/app/api/export/home/` | Pages and download |
| `src/lib/people/chart.ts` | The chart, profiles, departments, gaps |
| `src/lib/people/photo.ts` | Checking, cleaning, sealing a photo |
| `src/components/{OrgChart,Profile,Department}.tsx`, `src/app/{console,my}/chart/`, `src/app/api/{photos/[id],export/chart}/` | Pages, photo, download |

| Changed | How |
|---|---|
| `console/layout.tsx`, `Sidebar.tsx` | The menu comes from `menu.ts` |
| `console/page.tsx`, `console/analytics/page.tsx` | Dashboard for HR; test figures move |
| `console/exits/page.tsx` | Probation leaves; the old link leads on |
| `exit/numbers.ts` | Filter by location |
| `people/changes.ts` | `moveReports` and `giveManager` share their code |
| `my/directory`, `my/page.tsx`, structure, exit pages | Links to profiles, own photo, department head, moving the team |

## Interfaces the tasks share

```ts
// menu.ts (pure)
type MenuItem = { href: string; label: string; icon: string; count?: number };
type MenuSection = { name: string | null; items: MenuItem[] };                       // null: the top
menuFor(x: { role: Role; employees: boolean; allPeople: boolean; linked: boolean; counts: Counts }): MenuSection[];
isHere(path: string, href: string): boolean;

// home/late.ts (pure)
lateBy(days: DayKind[], since: Day, limit: number, today: Day): number;              // 0: not late

// home/lines.ts
type Places = { entity?: string; location?: string; department?: string };
linesFor(v: Viewer): Line[];                                                          // only those this reader may see
rowsOf(v: Viewer, key: LineKey, f: Places): Promise<Row[]>;                           // late first, oldest first
homeFor(v: Viewer, f: Places): Promise<{ line: Line; rows: Row[] | null }[]>;         // null: it failed to load

// home/figures.ts
type Figure = { key: FigureKey; value: string; how: string; months: { month: string; value: number | null }[] };
figuresFor(v: Viewer, f: Places): Promise<(Figure | { key: FigureKey; failed: true })[]>;
figureRows(v: Viewer, key: FigureKey, f: Places, month?: string): Promise<FigureRow[]>;
funnel(f: Places & { job?: string; source?: string; createdBy?: string }): Promise<Step[]>;

// people/chart.ts
type ChartPerson = { id: string; name: string; job: string | null; department: string | null; location: string | null; workEmail: string | null; managerId: string | null; direct: number; all: number; photo: boolean };
chartOn(v: Viewer, day: Day): Promise<{ people: Map<string, ChartPerson>; top: string[]; managerLeft: { name: string; team: string[] }[] }>;
profileFor(v: Viewer, id: string): Promise<Profile | null>;
departmentFor(v: Viewer, id: string, day: Day): Promise<DepartmentPage | null>;
gapsFor(v: Viewer): Promise<Gaps>;

// people/changes.ts
giveManager(actor: Actor, people: { id: string; version: number }[], x: { managerId: string; startsOn: Day; reason: string }): Promise<void>;

// people/photo.ts
cleanJpeg(b: Uint8Array): Uint8Array | null;                                          // pure
```

## Most likely to go wrong

| What | Caught by |
|---|---|
| A link disappears for one role | Every role's links compared with a list taken before the change |
| A number and its list differ for HR with one place | Every line, every filter, three kinds of HR |
| Late a day early or late, around a holiday or midnight | Task 3, by hand-made calendars |
| A private question shows through a count | A marker word looked for in page, number and download |
| A profile gives away a phone number or pay grade | The exact set of fields compared, by page and by direct request |
| Two HR users move one team at once | Task 12, both at the same moment |
| A photo keeps its location | A real photo with a location, byte by byte |

## Order
Tasks 1 to 8, then release 19 with your OK. Tasks 9 to 15, then release 20 with your OK. I build the tasks one after another in this session, with a fresh reviewer before each release, as for releases 16 to 18.
