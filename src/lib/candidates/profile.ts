/** One shape for a person who wants a job, whoever they are (apply-page DESIGN section 4): CandidateProfile shows it, for them before they send and for HR. Pure. */
import type { Profile as StudentProfile } from "../profile";
import { fieldOf, showAnswer, showNotice, showYears, type Answer, type Entry, type Form, type Kind, type Profile, type Sent } from "./form";
import type { Facts } from "./facts";
import { showDay } from "../people/fields";

type Who = { name: string; email: string | null; phone: string | null };
export type Person = Who & {
  kind: Kind | null; title: string | null; company: string | null; city: string | null; years: string | null; notice: string | null;
  links: string[]; note: string | null; profile: Profile; answers: Answer[]; pay: number | null;
  resume: { name: string; size?: number; href?: string } | null; updated: Date | null;
  asked: string[]; // what the ring counts, by key
  share?: number; // or its per cent, where another form asked
};
export type Item = { title: string; sub: string; when: string; about: string; chips: string[]; link: string | null };
export type Section = { key: string; title: string } & ({ text: string } | { chips: string[] } | { entries: Item[] } | { head: string[]; rows: string[][] } | { facts: [string, string][] });

/* From each kind of person */

const list = (x: unknown): Entry[] => (Array.isArray(x) ? x.filter((e) => typeof e === "object" && e !== null) : []);
const strings = (x: unknown): string[] => (Array.isArray(x) ? x.filter((s) => typeof s === "string") : []);
const noticeOf = (days: number | null, p: Profile) => (p.notice === "SERVING" ? `Serving it now${p.lastDay ? `, until ${showDay(p.lastDay)}` : ""}` : p.notice === "MORE" ? "More than 3 months" : showNotice(days));
const askedOf = (form: Form, kind: Kind) => ["resume", ...form.fields[kind].map((f) => f.key)];

/** Before it is sent, as the form's own check read it. */
export const fromSent = (who: Who, s: Sent, file: string, form: Form): Person => ({
  ...who, kind: s.kind, ...s.facts, years: showYears(s.facts.years), notice: noticeOf(s.facts.noticeDays, s.profile), links: [], note: s.note, profile: s.profile, answers: s.answers, pay: s.expectedPay,
  resume: { name: file }, updated: null, asked: askedOf(form, s.kind),
});

/** An application, or somebody waiting for a job. `pay` only for who may see it. */
export function fromKept(x: Who & Facts & { kind: string | null; link: string | null; note: string | null; profile: unknown; answers: unknown; updated: Date | null }, { form, pay, resume }: { form: Form; pay: number | null; resume: Person["resume"] }): Person {
  const profile = (typeof x.profile === "object" && x.profile !== null ? x.profile : {}) as Profile, kind = x.kind as Kind | null;
  return {
    name: x.name, email: x.email, phone: x.phone, kind, title: x.title, company: x.company, city: x.city, years: showYears(x.years), notice: noticeOf(x.noticeDays, profile), links: x.link ? [x.link] : [], note: x.note,
    profile, answers: (list(x.answers) as unknown as Answer[]).filter((a) => a.words && a.value !== undefined), pay, resume, updated: x.updated,
    asked: kind ? askedOf(form, kind) : ["resume", "contact", "city", "years", "company", "notice"], // added by HR, or before there was a form
  };
}

/** A student's own profile, which they keep up to date themselves. */
export const fromStudent = (x: Who & { updated: Date | null }, p: StudentProfile, resume: Person["resume"]): Person => ({
  ...x, phone: p.phone || x.phone, kind: null, title: null, company: null, city: null, years: null, notice: null, links: p.links, note: null, answers: [], pay: null, resume,
  profile: {
    summary: p.summary, skills: p.skills,
    education: p.education.map((e) => ({ level: e.degree, subject: e.field, institute: e.institution, marks: e.score, ...(e.startYear && { from: e.startYear }), ...(e.endYear && { to: e.endYear }) })),
    jobs: p.experience.map((e) => ({ title: e.title, company: e.organisation, from: e.start, to: e.end, about: e.description })),
  },
  asked: ["resume", "contact", "summary", "links", "education", "jobs", "skills"],
});

/** Someone in field hiring. The rest of what is asked there stands in its own form beside this; `share`: how much of it they have. */
export const fromField = ({ place, months, last, share, ...who }: Who & { place: string | null; months: number | null; last: string | null; share: number }): Person => ({
  ...who, share, asked: [], kind: null, title: null, company: last, city: place, years: months === null ? null : showYears(Math.round((months / 12) * 10) / 10), notice: null, links: [], note: null, profile: {}, answers: [], pay: null, resume: null, updated: null,
});

/* What is shown */

const say = (x: unknown) => (typeof x === "string" ? x : typeof x === "number" ? String(x) : "");
const month = (x: unknown) => (typeof x === "string" && /^\d{4}-\d{2}$/.test(x) ? new Date(`${x}-01`).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" }) : say(x));
const span = (e: Entry) => { const [from, to] = [month(e.from), month(e.to)]; return from ? `${from} to ${to || "present"}` : to && `Until ${to}`; };
const schooled = (e: Entry) => [say(e.from), say(e.to)].filter(Boolean).join(" to ");
const dots = (...x: unknown[]) => x.map(say).filter(Boolean).join(" · ");
const item = (e: Entry, title: unknown, sub: string, when: string): Item => ({ title: say(title) || sub, sub: say(title) ? sub : "", when, about: say(e.about), chips: strings(e.skills), link: say(e.link) || null });
const yesNo = (x: unknown) => (x === true ? "Yes" : "–");

/** Only those with something in them, in the order of the form. */
export function sectionsOf(p: Pick<Person, "profile" | "pay" | "note" | "answers">): Section[] {
  const { profile: x } = p, wanted = (x.wanted ?? {}) as Entry, out: Section[] = [];
  const add = (key: string, body: object, full: boolean, title = fieldOf(key)!.label) => { if (full) out.push({ key, title, ...body } as Section); };
  const entries = (key: string, of: unknown, show: (e: Entry) => Item) => { const all = list(of).map(show).filter((i) => i.title); add(key, { entries: all }, all.length > 0); };
  const facts = (key: string, title: string, rows: [string, string][]) => { const full = rows.filter(([, v]) => v); add(key, { facts: full }, full.length > 0, title); };

  add("headline", { text: x.headline }, !!say(x.headline));
  add("skills", { chips: strings(x.skills) }, strings(x.skills).length > 0);
  entries("jobs", x.jobs, (e) => item(e, e.title, dots(e.company, e.type), span(e)));
  entries("education", x.education, (e) => item(e, dots(e.level, e.subject), dots(e.institute, e.mode, e.marks), schooled(e)));
  const it = list(x.itSkills), length = (e: Entry) => [e.years !== undefined && showYears(Number(e.years)), e.months && `${say(e.months)} months`].filter(Boolean).join(" ");
  add("itSkills", { head: ["Name", "Version", "Last used", "Experience"], rows: it.map((e) => [say(e.name), say(e.version), say(e.lastUsed), length(e)]) }, it.length > 0);
  entries("projects", x.projects, (e) => item(e, e.title, dots(e.client, e.place), span(e)));
  add("summary", { text: x.summary }, !!say(x.summary));
  entries("achievements", x.achievements, (e) => item(e, e.title, say(e.kind), e.until ? `Valid until ${month(e.until)}` : ""));
  facts("wanted", "Work they’re looking for", [["Department", say(wanted.department)], ["Role", say(wanted.role)], ["Kind of work", say(wanted.type)], ["Shift", say(wanted.shift)], ["Cities", strings(x.cities).join(", ")], ["Expected salary", p.pay === null ? "" : `₹${p.pay.toLocaleString("en-IN")} a year`]]);
  const spoken = list(x.languages);
  add("languages", { head: ["Language", "Level", "Read", "Write", "Speak"], rows: spoken.map((e) => [say(e.name), say(e.level), yesNo(e.read), yesNo(e.write), yesNo(e.speak)]) }, spoken.length > 0);
  facts("more", "More", [["May work in", strings(x.permit).join(", ")], ["Career break", x.careerBreak ? span(x.careerBreak) : ""]]);
  add("note", { text: p.note }, !!p.note, "Note");
  facts("answers", "Answers", p.answers.map((a) => [a.words, showAnswer(a)]));
  return out;
}

/** In one cell of a download, an entry to a line. */
export function sectionText(s: Section): string {
  if ("text" in s) return s.text;
  if ("chips" in s) return s.chips.join(", ");
  const lines = "entries" in s ? s.entries.map((e) => [[e.title, e.sub, e.when, e.link].filter(Boolean).join(" · "), e.about, e.chips.join(", ")].filter(Boolean).join("\n"))
    : "facts" in s ? s.facts.map(([k, v]) => `${k}: ${v}`) : s.rows.map((r) => r.map((v, i) => (v === "Yes" ? s.head[i] : v === "–" ? "" : v)).filter(Boolean).join(" · "));
  return lines.join("\n");
}

/** How much of what was asked of them is there, in per cent. */
export function filled(p: Person): number {
  if (p.share !== undefined) return p.share;
  const there = new Set<string>(sectionsOf(p).map((s) => s.key));
  for (const [key, is] of Object.entries({ contact: p.email || p.phone, resume: p.resume, city: p.city, years: p.years, company: p.company || p.title, notice: p.notice, links: p.links.length, cities: p.profile.cities?.length, expectedPay: p.pay, permit: p.profile.permit?.length, careerBreak: p.profile.careerBreak, wanted: p.profile.wanted })) {
    if (is) there.add(key); else there.delete(key);
  }
  const counted = p.asked.filter((k) => k !== "expectedPay" || p.pay !== null); // who may not see it isn't told that it's missing
  return Math.round((100 * counted.filter((k) => there.has(k)).length) / counted.length);
}
