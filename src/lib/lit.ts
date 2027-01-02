/** What the browser needs to know about the menu: entries, and which one is lit. The table itself stays on the server (pages.ts). Pure. */
import type { IconName } from "./icons";

export type Entry = { href: string; label: string; icon?: IconName; words?: string; /** What else it stands for, when lit. */ under?: string[] };
export type Section = { name: string | null; items: Entry[] }; // null: the top, without a heading; "": the foot

/** With fewer pages than this, headings only get in the way. */
export const sectioned = (menu: Section[]) => menu.reduce((n, s) => n + s.items.length, 0) >= 8;

/** By whole parts of the address, so Openings doesn't light up for a page that only starts the same. */
const covers = (path: string, base: string) => path === base || (base !== "/console" && base !== "/my" && path.startsWith(`${base}/`));

/** The one entry a page belongs to: of several that cover it, the one that names it most closely. */
export function litBy(path: string, entries: Entry[]): Entry | undefined {
  const near = entries.flatMap((e) => [e.href, ...(e.under ?? [])].filter((b) => covers(path, b)).map((b) => ({ e, n: b.length })));
  return near.sort((a, b) => b.n - a.n)[0]?.e;
}

/** Pages that share an entry of the menu stand beside each other as tabs; this is the group a page is in. */
export const tabsAt = (path: string, groups: Entry[][]): Entry[] => groups.find((g) => g.some((e) => e.href === path)) ?? [];

/** The bar at the bottom of a phone: of these, what the person has. A section opens its first page and stands for all of it. */
const BAR: Record<string, string> = { Home: "Home", "My profile": "Profile", Inbox: "Inbox", "Time and leave": "Time", People: "People", Hiring: "Hiring" };
export const barOf = (menu: Section[]): Entry[] => {
  const all = menu.flatMap((s): Entry[] => (s.name ? [{ ...s.items[0], label: s.name, under: s.items.flatMap((e) => [e.href, ...(e.under ?? [])]) }] : s.items));
  return Object.keys(BAR).flatMap((name) => all.filter((e) => e.label === name).map((e) => ({ ...e, label: BAR[name] })));
};

/** What holds every word typed. Names that start with it come first, then names that hold it, then other words for it. */
export function fits<T extends Entry & { where?: string; about?: string }>(typed: string, entries: T[]): T[] {
  const q = typed.trim().toLowerCase(), words = q.split(/\s+/);
  if (!q) return [];
  const rank = (e: T) => { const name = e.label.toLowerCase(); return name.startsWith(q) ? 0 : words.every((w) => name.includes(w)) ? 1 : 2; };
  return entries.filter((e) => { const text = `${e.label} ${e.words ?? ""} ${e.where ?? ""} ${e.about ?? ""}`.toLowerCase(); return words.every((w) => text.includes(w)); }).sort((a, b) => rank(a) - rank(b));
}

/** Location is allowed on the attendance page and nowhere else, so to and from it the browser loads afresh (time-and-exit D10). */
const LOCATED = "/my/attendance";
export const loadsAfresh = (from: string, to: string) => from === LOCATED || to.split(/[?#]/)[0] === LOCATED;
