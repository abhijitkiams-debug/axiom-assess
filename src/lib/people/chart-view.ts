/** What is open on the chart, kept in its address so that it works without scripts and can be shared (hr-home FR-C1, FR-C2). Pure. */
import type { Chart, ChartPerson } from "./chart";

export const LEVEL = 50; // people under one manager on a page

/** `pages`: whose team is open, and at which page. Lists without a manager have a page too: "top", "unknown", and "left0" and on. */
export type Opened = { all: boolean; pages: Map<string, number>; who: string | null };

export function openedFrom(c: Chart, s: { open?: unknown; who?: unknown }): Opened {
  const who = typeof s.who === "string" && c.people.has(s.who) ? s.who : null, pages: Opened["pages"] = new Map();
  if (typeof s.open === "string") {
    for (const part of s.open.slice(0, 8000).split(",")) {
      const [, id, page] = /^([\w-]{1,64})(?:\.([1-9]\d{0,3}))?$/.exec(part.trim()) ?? [];
      if (id) pages.set(id, Number(page ?? 1));
    }
  } else if (who) {
    const show = (key: string, team: string[], id: string) => pages.set(key, Math.floor(team.indexOf(id) / LEVEL) + 1);
    if (c.teams.has(who)) pages.set(who, 1);
    const line = [who];
    let at = who;
    for (let up = c.people.get(at)!.managerId; up && c.teams.get(up)?.includes(at) && !line.includes(up); up = c.people.get(at)!.managerId) { show(up, c.teams.get(up)!, at); line.push(up); at = up; }
    for (const [key, team] of [["top", c.top], ["unknown", c.unknown], ...c.managerLeft.map((m, i) => [`left${i}`, m.team])] as [string, string[]][]) if (team.includes(at)) show(key, team, at);
  } else if (s.open === undefined) {
    const most = c.top.reduce<string | null>((a, b) => (c.people.get(b)!.all > (a ? c.people.get(a)!.all : 0) ? b : a), null);
    if (most) pages.set("top", Math.floor(c.top.indexOf(most) / LEVEL) + 1).set(most, 1);
  }
  return { all: s.open === "all", pages: s.open === "all" ? new Map() : pages, who };
}

/** The address after one press: a team opened, closed (null) or turned to a page. */
export function openText(o: Opened, key: string, page: number | null): string {
  const pages = new Map(o.pages);
  if (page === null) pages.delete(key); else pages.set(key, page);
  return [...pages].map(([k, n]) => (n > 1 ? `${k}.${n}` : k)).join(",");
}

/** Every word is somewhere in what the chart says about them. */
export function findOn(c: Chart, q: string): ChartPerson[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return words.length ? [...c.people.values()].filter((p) => { const text = [p.name, p.job, p.department, p.location, p.workEmail].join("\n").toLowerCase(); return words.every((w) => text.includes(w)); }) : [];
}
