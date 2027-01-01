/**
 * What the agent asks about, from when, and in which words (agent-chases FR-A3, Part C, DESIGN section 3). Pure. The owner approved these words: a
 * message says nothing private and nothing about anybody else, so a name or a detail of the dashboard's row never gets in here.
 */
import type { LineKey, Row } from "../home/lines";
import { addDays, type Day } from "../people/fields";

export type Kind = Extract<LineKey, "documents" | "unanswered" | "joining" | "policies" | "items" | "exits" | "signins" | "times" | "scorecards" | "nobody" | "jobs" | "mandates" | "stages" | "verifications" | "expiring">;
/** `most`: how many messages about one thing. `candidates`: only candidates have it, so it needs the lawyer's yes. `field`: there while field hiring is on. */
export const KINDS: Record<Kind, { name: string; most: 1 | 3; candidates?: true; field?: true }> = {
  policies: { name: "Policies not accepted", most: 3 },
  items: { name: "Items not confirmed", most: 3 },
  joining: { name: "Joining tasks", most: 3 },
  exits: { name: "Exit tasks", most: 3 },
  signins: { name: "Sign-ins still open", most: 3 },
  times: { name: "Interview times without a yes", most: 1 },
  scorecards: { name: "Scorecards missing", most: 3 },
  nobody: { name: "No interviewer free", most: 3 },
  jobs: { name: "Jobs past their last day to apply", most: 3 },
  documents: { name: "Joiners’ documents missing", most: 3, candidates: true },
  unanswered: { name: "Offers without an answer", most: 3, candidates: true },
  mandates: { name: "Mandates past their target date", most: 3, field: true },
  stages: { name: "People past a stage’s time", most: 3, field: true },
  verifications: { name: "Police verifications overdue", most: 3, candidates: true, field: true },
  expiring: { name: "Papers expired or about to", most: 3, candidates: true, field: true },
};
export const isKind = (k: unknown): k is Kind => typeof k === "string" && Object.hasOwn(KINDS, k);

/** What a candidate has to have agreed to before anyone writes to them: these words, behind the company's name, in the consent kept with their application. */
export const MAY_WRITE = "may contact me about it, also on WhatsApp.";

/** "over": too late to ask whoever had to act. An offer past its date can't be answered any more. */
export function ripe(kind: Kind, r: Row, today: Day): "no" | "ask" | "over" {
  const when = (yes: boolean) => (yes ? "ask" as const : "no" as const);
  switch (kind) {
    case "documents": case "items": case "scorecards": case "nobody": case "jobs": return when(r.late);
    case "joining": case "policies": case "exits": return when(r.since <= today);
    case "unanswered": return r.since < today ? "over" : when(addDays(r.since, -2) <= today);
    default: return "ask";
  }
}

/** One thing in a message. `staff`: they work here. `desk`: a desk's task. `day`: its date, for an offer. */
export type Open = { kind: Kind; day: Day; staff: boolean; desk?: boolean };

const long = (day: Day) => new Date(day).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
type Phrase = { of: (o: Open) => boolean; once?: true; say: (n: number, first: Open) => string };
const some = (one: string, many: string) => (n: number) => (n === 1 ? one : `${n} ${many}`);
const PAPER = (o: Open) => o.kind === "verifications" || o.kind === "expiring";
/** In the order a message names them. `once`: done in one go, however many wait for it. */
const PHRASES: Phrase[] = [
  { of: (o) => o.kind === "unanswered", once: true, say: (_, o) => `our offer, which waits for your answer until ${long(o.day)}` },
  { of: (o) => o.kind === "documents", once: true, say: () => "documents for your joining" },
  { of: (o) => o.kind === "verifications" && !o.staff, once: true, say: () => "a paper for your joining" },
  { of: (o) => o.kind === "expiring" && !o.staff, say: some("a paper to renew", "papers to renew") },
  { of: (o) => o.kind === "joining" || o.kind === "exits", say: some("a task that is due", "tasks that are due") },
  { of: (o) => o.kind === "policies", say: some("a policy to read and accept", "policies to read and accept") },
  { of: (o) => o.kind === "items", say: some("an item to confirm", "items to confirm") },
  { of: (o) => o.kind === "times", say: some("an interview time to say yes or no to", "interview times to say yes or no to") },
  { of: (o) => o.kind === "scorecards", say: some("a scorecard to fill in", "scorecards to fill in") },
  { of: (o) => o.kind === "nobody", once: true, say: () => "your free hours for interviews" },
  { of: (o) => o.kind === "jobs", say: some("a job whose last day to apply has passed", "jobs whose last day to apply has passed") },
  { of: (o) => o.kind === "mandates", say: some("a mandate past its target date", "mandates past their target date") },
  { of: (o) => o.kind === "stages", say: some("somebody in a mandate who waits for the next step", "people in mandates who wait for the next step") },
  { of: (o) => PAPER(o) && o.staff, say: some("something in your record to bring up to date", "things in your record to bring up to date") },
];
/** How many things wait, and each in a few words. */
export function words(open: Open[]): { n: number; list: string[] } {
  const said = PHRASES.flatMap((p) => { const mine = open.filter(p.of); return mine.length ? [{ n: p.once ? 1 : mine.length, text: p.say(mine.length, mine[0]) }] : []; });
  return { n: said.reduce((n, s) => n + s.n, 0), list: said.map((s) => s.text) };
}

const PAGES: Record<Kind, string> = {
  documents: "/me/offer", unanswered: "/me/offer", joining: "/my/tasks", exits: "/my/tasks", policies: "/my/documents", items: "/my/tasks", signins: "/console", times: "/console/interviews",
  scorecards: "/console/interviews", nobody: "/console/interviews", jobs: "/console/openings", mandates: "/console/mandates", stages: "/console/mandates", verifications: "/me/papers", expiring: "/me/papers",
};
/** Where all of it can be done; else the start page they share. */
export function pageOf(open: Open[]): string {
  const at = new Set(open.map((o) => (o.desk ? "/my/desk" : o.kind === "times" && !o.staff ? "/me" : PAGES[o.kind])));
  if (at.size === 1) return [...at][0];
  const starts = [...at].map((p) => `/${p.split("/")[1]}`);
  return ["/my", "/me", "/console"].find((s) => starts.includes(s))!;
}

/** The first word of a name, or all of it where that is an initial or a single character. */
export function firstName(name: string): string {
  const all = name.trim().split(/\s+/), [first] = all;
  return first.endsWith(".") || [...first].length === 1 ? all.join(" ") : first;
}

export function textOf(x: { to: string; from: string; company: string; base: string; open: Open[] }): string {
  const { n, list } = words(x.open), said = list.length === 1 ? list[0] : `${list.slice(0, -1).join(", ")}, and ${list.at(-1)}`;
  return `Hi ${firstName(x.to)}, ${n} ${n === 1 ? "thing waits" : "things wait"} for you ${x.open.some((o) => o.staff) ? "in Axiom" : `at ${x.company}`}: ${said}.\nPlease open ${x.base}${pageOf(x.open)}\n${firstName(x.from)}, for ${x.company}`;
}

/** WhatsApp's public link, opened by the sender's own browser. Without a number it shows their contacts to pick from. */
export const whatsapp = (text: string, number: string | null) => `https://wa.me/${number ?? ""}?text=${encodeURIComponent(text)}`;

/** A number as WhatsApp wants it: digits that begin with the country code. Null where that isn't there, since a guess could reach a stranger. */
export function digits(typed: string): string | null {
  const plain = typed.replace(/[\s().-]/g, ""), m = /^(?:\+|00)([1-9]\d{7,14})$/.exec(plain);
  return m && (!m[1].startsWith("91") || m[1].length === 12) ? m[1] : null;
}
