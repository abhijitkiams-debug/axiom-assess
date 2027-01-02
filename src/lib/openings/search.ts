/** Finding a job on a company's public page (apply-page FR-11). Worked out from the open jobs, which are read whole there; what was asked stands in the address. */
import type { PublicJob } from "./apply";

const DAY = 86_400_000;
const EXPERIENCE: Record<string, { label: string; from: number; to: number }> = {
  fresher: { label: "Fresher", from: 0, to: 0 }, "0-2": { label: "Up to 2 years", from: 0, to: 2 }, "3-5": { label: "3 to 5 years", from: 3, to: 5 },
  "6-10": { label: "6 to 10 years", from: 6, to: 10 }, "11-60": { label: "More than 10 years", from: 11, to: 60 },
};
const POSTED: Record<string, { label: string; days: number }> = { "1": { label: "Last 24 hours", days: 1 }, "7": { label: "Last 7 days", days: 7 }, "30": { label: "Last 30 days", days: 30 } };

/** A job that says nothing about experience is for everyone. */
function fits(j: PublicJob, choice: string): boolean {
  const { from, to } = EXPERIENCE[choice];
  if (j.takes === (choice === "fresher" ? "Experienced" : "Fresher")) return false;
  return (j.yearsFrom ?? 0) <= to && from <= (j.yearsTo ?? 60);
}

type Key = "exp" | "loc" | "dept" | "mode" | "type" | "posted";
type Kind = { key: Key; label: string; fixed?: Record<string, { label: string }>; has: (j: PublicJob, choice: string, now: Date) => boolean; of?: (j: PublicJob) => string | null; one?: true };
const by = (key: Key, label: string, of: (j: PublicJob) => string | null): Kind => ({ key, label, of, has: (j, c) => of(j) === c });
const FILTERS: Kind[] = [
  { key: "exp", label: "Experience", fixed: EXPERIENCE, has: fits },
  by("loc", "Location", (j) => j.location), by("dept", "Department", (j) => j.department), by("mode", "Work mode", (j) => j.workMode), by("type", "Kind of work", (j) => j.type),
  { key: "posted", label: "Posted", fixed: POSTED, has: (j, c, now) => !!j.since && now.getTime() - j.since.getTime() <= POSTED[c].days * DAY, one: true },
];

export type Asked = { q: string; place: string; sort: "new" | "best"; from: string; page: number; chosen: Record<Key, string[]> };
/** What the address asks for; whatever makes no sense in it is left out. */
export function askedFor(s: Record<string, string | string[] | undefined>): Asked {
  const first = (k: string, max: number) => ([s[k]].flat()[0] ?? "").trim().slice(0, max);
  const chosen = Object.fromEntries(FILTERS.map(({ key, fixed, one }) => {
    const all = [...new Set([s[key] ?? []].flat().slice(0, 20).map((v) => v.trim().slice(0, 200)))].filter((v) => v && (!fixed || Object.hasOwn(fixed, v)));
    return [key, one ? all.slice(0, 1) : all];
  })) as Asked["chosen"];
  return { q: first("q", 120), place: first("place", 120), sort: first("sort", 10) === "best" ? "best" : "new", from: first("from", 40), page: Math.min(Math.max(1, Math.floor(Number(first("page", 6))) || 1), 1000), chosen };
}

/** The address of this search. `press`: with one choice put on or, pressed again, taken off. Another search starts at its first page. */
export function addressOf(a: Asked, press: Partial<Record<Key, string>> = {}, page = 1): string {
  const p = new URLSearchParams();
  if (a.q) p.set("q", a.q);
  if (a.place) p.set("place", a.place);
  if (a.sort === "best") p.set("sort", "best");
  for (const { key, one } of FILTERS) {
    const v = press[key], now = a.chosen[key];
    for (const c of v === undefined ? now : now.includes(v) ? now.filter((x) => x !== v) : one ? [v] : [...now, v]) p.append(key, c);
  }
  if (a.from) p.set("from", a.from);
  if (page > 1) p.set("page", String(page));
  return `?${p}`;
}

const wordsOf = (s: string) => s.toLowerCase().split(/\s+/).filter(Boolean);
/** What a job says, the part that counts most first. */
const parts = (j: PublicJob) => [j.title, j.skills.join(" "), [j.department, j.type, j.location, j.workMode, j.education].join(" "), j.description].map((s) => s.toLowerCase());
const WEIGHT = [8, 4, 2, 1];

export type Filter = { key: Key; label: string; options: { value: string; label: string; count: number; on: boolean }[] };
export function search(jobs: PublicJob[], a: Asked, now: Date): { jobs: PublicJob[]; filters: Filter[] } {
  const words = wordsOf(a.q), place = wordsOf(a.place);
  const found = jobs.map((j) => ({ j, says: parts(j), where: [j.location, j.workMode].join(" ").toLowerCase() }))
    .filter(({ says, where }) => words.every((w) => says.some((s) => s.includes(w))) && place.every((w) => where.includes(w)));
  const passes = (j: PublicJob, but?: Key) => FILTERS.every((f) => f.key === but || !a.chosen[f.key].length || a.chosen[f.key].some((c) => f.has(j, c, now)));
  const filters = FILTERS.flatMap((f): Filter[] => {
    const among = found.filter(({ j }) => passes(j, f.key)).map(({ j }) => j), on = a.chosen[f.key];
    const values = f.fixed ? Object.keys(f.fixed) : [...new Set([...among.flatMap((j) => f.of!(j) ?? []), ...on])].sort((x, y) => x.localeCompare(y));
    const options = values.map((value) => ({ value, label: f.fixed?.[value].label ?? value, count: among.filter((j) => f.has(j, value, now)).length, on: on.includes(value) })).filter((o) => o.on || o.count);
    return on.length || options.some((o) => o.count < among.length) ? [{ key: f.key, label: f.label, options }] : [];
  });
  const score = (says: string[]) => words.reduce((n, w) => n + WEIGHT[says.findIndex((s) => s.includes(w))], 0), day = (j: PublicJob) => j.since?.getTime() ?? 0;
  const left = found.filter(({ j }) => passes(j)).sort((x, y) => (a.sort === "best" ? score(y.says) - score(x.says) : 0) || day(y.j) - day(x.j));
  return { jobs: left.map(({ j }) => j), filters };
}

export function ago(since: Date | null, now: Date): string | null {
  if (!since) return null;
  const days = Math.floor((now.getTime() - since.getTime()) / DAY);
  return days < 1 ? "Today" : days > 30 ? "More than 30 days ago" : `${days} ${days === 1 ? "day" : "days"} ago`;
}

/** Open jobs like this one: the same department or place, or a skill in common. */
export function similar(job: PublicJob, jobs: PublicJob[]): PublicJob[] {
  const skills = job.skills.map((s) => s.toLowerCase());
  const like = (j: PublicJob) => (j.department && j.department === job.department ? 3 : 0) + (j.location && j.location === job.location ? 1 : 0) + 2 * j.skills.filter((s) => skills.includes(s.toLowerCase())).length;
  return jobs.filter((j) => j.id !== job.id && like(j)).sort((x, y) => like(y) - like(x)).slice(0, 4);
}

const years = (n: number) => `${n} ${n === 1 ? "year" : "years"}`;
/** “3 to 6 years”, “Fresher”. */
export function asksFor({ yearsFrom: from, yearsTo: to, takes }: Pick<PublicJob, "yearsFrom" | "yearsTo" | "takes">): string | null {
  if (from === null) return to === null ? takes : `Up to ${years(to)}`;
  return to === null ? `${years(from)} or more` : from === to ? years(from) : `${from} to ${years(to)}`;
}
