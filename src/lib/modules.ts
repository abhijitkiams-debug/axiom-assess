/**
 * What a role a company made may open (roles-and-users, ADR-016). Pure. The kind of account, STAFF, is on no list of roles, so it opens nothing until a page,
 * a download or an action names its module and asks here. A module that isn't in the role is shut.
 */
export const MODULES = {
  CAMPUS: { name: "Campus drives", needs: "CANDIDATES" },
  OPENINGS: { name: "Openings", needs: "CANDIDATES" },
  FIELD: { name: "Field hiring", needs: null },
  CANDIDATES: { name: "Candidates", needs: null },
  TESTS: { name: "Tests and results", needs: "CANDIDATES" },
  QUESTIONS: { name: "Question bank", needs: null },
  INTERVIEWS: { name: "Interviews", needs: "CANDIDATES" },
  OFFERS: { name: "Offers", needs: "CANDIDATES" },
  JOINING: { name: "Joining", needs: "CANDIDATES" },
  EMPLOYEES: { name: "Employees", needs: null },
  TIME: { name: "Time and leave", needs: "EMPLOYEES" },
  LETTERS: { name: "Letters and policies", needs: "EMPLOYEES" },
  ASSETS: { name: "Assets and desks", needs: "EMPLOYEES" },
  PROBATION: { name: "Probation", needs: "EMPLOYEES" },
  EXITS: { name: "Exits", needs: "EMPLOYEES" },
} as const;
export type Module = keyof typeof MODULES;
export type Level = "SEE" | "MANAGE";
export type Levels = Partial<Record<Module, Level>>;
export const MODULE_KEYS = Object.keys(MODULES) as Module[];

/** Never part of a module, and off in a new role (FR-3). */
export const TICKS = { SALARY: "Salary offered", PAPERS: "Personal papers", DOWNLOADS: "Downloads" } as const;
export type Tick = keyof typeof TICKS;

/** Whose a console page is, by its address. Only for what the page draws: who gets in, and what they may change, each page and action asks by name. */
const OWNERS: [string, Module[]][] = [
  ["openings", ["OPENINGS"]], ["mandates", ["FIELD"]], ["packs", ["FIELD"]], ["drives", ["CAMPUS", "OPENINGS"]], ["candidates", ["CANDIDATES"]],
  ["assessments", ["TESTS"]], ["attempts", ["TESTS"]], ["monitor", ["TESTS"]], ["violations", ["TESTS"]], ["results", ["TESTS"]], ["analytics", ["TESTS"]], ["questions", ["QUESTIONS"]], ["subjects", ["QUESTIONS"]],
  ["offers", ["OFFERS"]], ["joining", ["JOINING"]], ["employees", ["EMPLOYEES"]], ["chart", ["EMPLOYEES"]], ["structure", ["EMPLOYEES"]], ["groups", ["EMPLOYEES"]],
  ["policies", ["LETTERS"]], ["letters", ["LETTERS"]], ["assets", ["ASSETS"]], ["desks", ["ASSETS"]], ["attendance", ["TIME"]], ["leave", ["TIME"]], ["probation", ["PROBATION"]], ["exits", ["EXITS"]],
];
/** A page of a module that is not at Manage. One's own pages, interviews included, are nobody's here. */
export function looksOnly(path: string, levels: Levels): boolean {
  const [, area, page] = path.split("/"), owners = area === "console" ? OWNERS.find(([p]) => p === page)?.[1] : undefined;
  return !!owners && !owners.some((m) => levels[m] === "MANAGE");
}

/** Addresses that are only for changing something, by what they ask for or by their page. */
const ASKS = ["do", "edit", "ask", "no", "paper", "term"], CHANGES = /\/(new|import|upload|setup|files|opening|sign-ins|close|gaps|structure|groups|templates|ai|form)(\/|$)/;
export const asksToChange = (href: string) => ASKS.some((k) => new URL(href, "http://x").searchParams.has(k));
const OPEN_TO_ALL = [undefined, "", "inbox", "to-send", "interviews", "waiting"];

/** What is done on a record but belongs to another module: by page, then by what `do` asks for. */
const PANELS: Record<string, { own: Module } & Record<string, Module>> = {
  employees: { own: "EMPLOYEES", probation: "PROBATION", exit: "EXITS", letter: "LETTERS", write: "LETTERS", promotion: "LETTERS", add: "LETTERS", off: "LETTERS" },
  exits: { own: "EXITS", letter: "LETTERS", release: "LETTERS" },
};
export const panelModule = (page: "employees" | "exits", what: string): Module => PANELS[page][what] ?? PANELS[page].own;

/** Whether a link leads a company-made role anywhere. Only for what the page draws, like looksOnly. `looks`: the part of the page it stands in is for looking. */
export function linkOpens(href: string, path: string, u: Pick<Staff, "levels" | "ticks">, looks: boolean): boolean {
  const to = new URL(href, `http://x${path}`), [, area, page, next] = to.pathname.split("/");
  if (to.host !== "x" || (area !== "console" && area !== "api")) return true;
  const files: Record<string, Module[]> = { "employee-files": ["LETTERS"], "policy-files": ["LETTERS"], "leave-files": ["TIME"], "offer-files": ["OFFERS", "JOINING"], "prospect-files": ["OPENINGS"] };
  if (area === "api") return page === "export" ? u.ticks.includes("DOWNLOADS") : !files[page] || files[page].some((m) => !!u.levels[m]);
  const panel = PANELS[page]?.[to.searchParams.get("do") ?? ""];
  if (panel) return u.levels[panel] === "MANAGE";
  if (to.pathname === path) return !(looks && asksToChange(href));
  // One offer is for Offers and Joining alike; its letter templates belong to Letters.
  // People with experience are for Openings, students for Candidates, and both are added on one page.
  const owners: Module[] | undefined = page === "candidates" && next === "waiting" ? ["OPENINGS"] : page === "candidates" && (next === "new" || next === "upload") ? ["CANDIDATES", "OPENINGS"] : page !== "offers" || !next || next === "new" ? OWNERS.find(([p]) => p === page)?.[1] : next === "templates" ? ["LETTERS"] : ["OFFERS", "JOINING"];
  if (!owners) return OPEN_TO_ALL.includes(page);
  if (page === "offers" && next === "new" && !u.ticks.includes("SALARY")) return false; // the letter says it
  const need = asksToChange(href) || CHANGES.test(to.pathname) ? "MANAGE" : "SEE";
  return owners.some((m) => u.levels[m] === "MANAGE" || (need === "SEE" && !!u.levels[m]));
}

/** With the signed-in user, read anew at every request. Null is everything; a list is those and no others. */
export type Staff = { role: string; levels: Levels; ticks: Tick[]; organisations: string[] | null; openings: string[] | null; allMandates: boolean };
type Asker = { role: string; staff?: Staff | null };

const LEVELS: readonly unknown[] = ["SEE", "MANAGE"];
/** From the database or a form. What isn't known is left out, which is shut. */
export const levelsFrom = (x: unknown): Levels =>
  x && typeof x === "object" ? Object.fromEntries(MODULE_KEYS.flatMap((m) => (Object.hasOwn(x, m) && LEVELS.includes((x as Levels)[m]) ? [[m, (x as Levels)[m]]] : []))) : {};
export const ticksFrom = (x: unknown): Tick[] => (Array.isArray(x) ? (Object.keys(TICKS) as Tick[]).filter((t) => x.includes(t)) : []);

export const staffFrom = (
  role: { name: string; levels: unknown; ticks: unknown },
  reach: { allOrganisations: boolean; organisationIds: string[]; allOpenings: boolean; allMandates: boolean },
  given: string[],
): Staff => ({
  role: role.name, levels: levelsFrom(role.levels), ticks: ticksFrom(role.ticks),
  organisations: reach.allOrganisations ? null : reach.organisationIds, openings: reach.allOpenings ? null : given, allMandates: reach.allMandates,
});

/** Whether a company-made role opens this. Today's roles are named where they get in, so here the answer for them is always no. */
export function may(u: Asker, module: Module, level: Level): boolean {
  const has = u.role === "STAFF" && u.staff && Object.hasOwn(u.staff.levels, module) ? u.staff.levels[module] : undefined;
  return has === "MANAGE" || (has === "SEE" && level === "SEE");
}

/** Salary, papers and downloads, asked after the page or download let them in. Today's roles keep what they get there. */
export const tick = (u: Asker, t: Tick): boolean => u.role !== "STAFF" || !!u.staff?.ticks.includes(t);

/** A module's pages name people of another one: it brings See of that, and the form says so. */
export function withNeeds(x: Levels): { levels: Levels; added: Module[] } {
  const added = [...new Set(MODULE_KEYS.flatMap((m) => (x[m] && MODULES[m].needs ? [MODULES[m].needs] : [])))].filter((m) => !x[m]);
  return { levels: levelsFrom({ ...x, ...Object.fromEntries(added.map((m) => [m, "SEE"])) }), added };
}

export const opensOf = (x: Levels): { module: Module; name: string; level: Level }[] => MODULE_KEYS.flatMap((m) => (x[m] ? [{ module: m, name: MODULES[m].name, level: x[m] }] : []));
