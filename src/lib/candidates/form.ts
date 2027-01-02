/**
 * The application form (apply-page, DESIGN section 3): what it can ask, what HR set laid over it, and the one check of a sent form.
 * The page, the preview, the server, HR's page and the download all read this. Pure, so the browser may use it too.
 */
import { addDays, isDay, showDay, TYPE_LABEL, type Day } from "../people/fields";
import type { Facts } from "./facts";

export const KIND_LABEL = { FRESHER: "Fresher", EXPERIENCED: "Experienced" } as const;
export type Kind = keyof typeof KIND_LABEL;
export const KINDS = Object.keys(KIND_LABEL) as Kind[];
export const RULE_LABEL = { REQUIRED: "Required", OPTIONAL: "Optional", OFF: "Off" } as const;
export type Rule = keyof typeof RULE_LABEL;
export const QUESTION_LABEL = { TEXT: "Short text", LONG: "Long text", NUMBER: "Number", DATE: "Date", YESNO: "Yes or no", ONE: "Choose one", MANY: "Choose several" } as const;
export type QuestionKind = keyof typeof QUESTION_LABEL;
export const QUESTIONS_MOST = { company: 20, job: 10 };
export const NOTICE_LABEL = { "0": "Can join at once", "15": "15 days or less", "30": "1 month", "60": "2 months", "90": "3 months", MORE: "More than 3 months", SERVING: "Serving it now" } as const;
export const WORK_MODES = { OFFICE: "Office", HYBRID: "Hybrid", REMOTE: "Remote" } as const;
export const STEPS = ["You and your resume", "Experience and education", "Questions", "Check and agree"] as const;

/* The ready-made fields */

/** One box of an entry: “months” are 2027-01, “years” 2027. */
export type Part = { key: string; label: string; as: "text" | "long" | "month" | "year" | "number" | "choice" | "chips" | "link" | "check"; max?: number; needed?: boolean; choices?: readonly string[]; hint?: string };
type Shape = "text" | "long" | "chips" | "years" | "notice" | "money" | "list" | "group";
export type FieldDef = {
  key: string; label: string; step: 0 | 1 | 2; shape: Shape; starts: Record<Kind, Rule | null>; // null: never asked of them
  one?: string; // an entry of a list, as in “Add a project”
  hint?: string; max?: number; parts?: readonly Part[];
  only?: "PROFILE"; // a job says it for itself
};

const LEVELS = ["Doctorate", "Postgraduate", "Graduate", "Diploma", "Class 12", "Class 10"] as const;
const WORK = Object.values(TYPE_LABEL);
const FROM: Part = { key: "from", label: "From", as: "month" }, TO: Part = { key: "to", label: "To", as: "month", hint: "Leave empty if it still goes on." };
const both = (r: Rule) => ({ FRESHER: r, EXPERIENCED: r });
const worked = (r: Rule) => ({ FRESHER: null, EXPERIENCED: r });

export const FIELDS: readonly FieldDef[] = [
  { key: "city", label: "Current city", step: 0, shape: "text", max: 120, starts: both("REQUIRED") },
  { key: "years", label: "Total experience", step: 0, shape: "years", starts: worked("REQUIRED") },
  { key: "notice", label: "Notice period", step: 0, shape: "notice", starts: worked("REQUIRED") },
  { key: "headline", label: "Headline", step: 0, shape: "text", max: 250, hint: "You in one line, such as “Accountant with six years in GST and audits”.", starts: both("OPTIONAL") },
  { key: "skills", label: "Key skills", step: 0, shape: "chips", max: 20, hint: "Up to 20. Press Enter or a comma after each.", starts: both("REQUIRED") },
  {
    key: "jobs", label: "Employment", one: "job", step: 1, shape: "list", max: 10, starts: { FRESHER: "OPTIONAL", EXPERIENCED: "REQUIRED" }, parts: [
      { key: "title", label: "Job title", as: "text", needed: true }, { key: "company", label: "Company", as: "text", needed: true }, { key: "type", label: "Kind of work", as: "choice", choices: WORK },
      { ...FROM, needed: true }, { ...TO, hint: "Leave empty if you work there now." }, { key: "about", label: "What you did", as: "long" }, { key: "skills", label: "Main skills", as: "chips" }],
  },
  {
    key: "education", label: "Education", one: "degree or class", step: 1, shape: "list", max: 6, starts: both("REQUIRED"), parts: [
      { key: "level", label: "Degree or class", as: "choice", choices: LEVELS, needed: true }, { key: "subject", label: "Subject", as: "text" }, { key: "institute", label: "Where you studied", as: "text", needed: true },
      { key: "from", label: "From", as: "year" }, { key: "to", label: "To", as: "year", hint: "Or the year you expect to finish." }, { key: "mode", label: "Full or part time", as: "choice", choices: ["Full time", "Part time", "Distance"] }, { key: "marks", label: "Marks", as: "text", max: 40, hint: "Such as 78% or 8.1 of 10." }],
  },
  {
    key: "itSkills", label: "IT skills", one: "IT skill", step: 1, shape: "list", max: 15, starts: both("OPTIONAL"), parts: [
      { key: "name", label: "Name", as: "text", needed: true }, { key: "version", label: "Version", as: "text", max: 40 }, { key: "lastUsed", label: "Last used", as: "year" }, { key: "years", label: "Years", as: "number", max: 60 }, { key: "months", label: "Months", as: "number", max: 11 }],
  },
  {
    key: "projects", label: "Projects", one: "project", step: 1, shape: "list", max: 10, starts: both("OPTIONAL"), parts: [
      { key: "title", label: "Title", as: "text", needed: true }, { key: "client", label: "Client or company", as: "text" }, { key: "place", label: "Place", as: "text" }, FROM, TO, { key: "about", label: "What it was", as: "long" }],
  },
  {
    key: "achievements", label: "Accomplishments", one: "accomplishment", step: 1, shape: "list", max: 10, hint: "A certificate, an online profile, a work sample.", starts: both("OPTIONAL"), parts: [
      { key: "kind", label: "Kind", as: "choice", choices: ["Online profile", "Work sample", "Publication", "Presentation", "Patent", "Certificate"], needed: true }, { key: "title", label: "Title", as: "text", needed: true },
      { key: "link", label: "Link", as: "link" }, { key: "about", label: "In a line", as: "text", max: 250 }, { key: "until", label: "Valid until", as: "month" }],
  },
  { key: "summary", label: "Summary", step: 1, shape: "long", max: 1000, starts: both("OPTIONAL") },
  { key: "cities", label: "Cities you’d work in", step: 2, shape: "chips", max: 10, starts: both("OPTIONAL") },
  {
    key: "wanted", label: "Work you’re looking for", step: 2, shape: "group", only: "PROFILE", starts: both("OPTIONAL"), parts: [
      { key: "department", label: "Department", as: "text" }, { key: "role", label: "Role", as: "text" }, { key: "type", label: "Kind of work", as: "choice", choices: WORK }, { key: "shift", label: "Shift", as: "choice", choices: ["Day", "Night", "Either"] }],
  },
  { key: "expectedPay", label: "Expected salary a year", step: 2, shape: "money", hint: "In rupees. Kept locked, and seen only by the few who handle salaries.", starts: worked("OFF") },
  {
    key: "languages", label: "Languages", one: "language", step: 2, shape: "list", max: 8, starts: both("OPTIONAL"), parts: [
      { key: "name", label: "Language", as: "text", needed: true }, { key: "level", label: "Level", as: "choice", choices: ["Beginner", "Comfortable", "Fluent"] }, { key: "read", label: "Read", as: "check" }, { key: "write", label: "Write", as: "check" }, { key: "speak", label: "Speak", as: "check" }],
  },
  { key: "permit", label: "Countries you may work in", step: 2, shape: "chips", max: 10, starts: both("OFF") },
  { key: "careerBreak", label: "Career break", step: 2, shape: "group", starts: both("OFF"), parts: [{ ...FROM, needed: true }, TO] },
  { key: "note", label: "A short note", step: 2, shape: "long", max: 2000, starts: both("OPTIONAL") },
];
export const fieldOf = (key: string) => FIELDS.find((f) => f.key === key);

/* What HR set, laid over them */

/** A row of FormField. */
export type Setting = {
  id: string; openingId: string | null; key: string; rule: string; words: string | null; hint: string | null; kind: string | null; choices: string[]; asks: string | null; place: number; retiredAt: Date | null;
};
export type Question = { key: string; words: string; hint: string | null; kind: QuestionKind; choices: string[]; asks: Kind | null; rule: Rule };
export type Form = { kinds: Kind[]; fields: Record<Kind, { key: string; rule: Rule }[]>; questions: Question[]; /** Needed parts that may be left empty here. */ spare?: string[] };
export type Job = { id: string; takes: string | null };

/** The form for a job, or without one. What is off is not in it. */
export function formOf(rows: Setting[], job: Job | null): Form {
  const live = rows.filter((r) => !r.retiredAt), ours = live.filter((r) => !r.openingId), its = live.filter((r) => job && r.openingId === job.id);
  const set = (key: string) => (its.find((r) => r.key === key) ?? ours.find((r) => r.key === key))?.rule as Rule | undefined;
  const asked = (kind: Kind) => FIELDS.flatMap((f) => {
    const starts = f.starts[kind], said = set(f.key) ?? starts;
    if (!starts || said === "OFF" || !said || (job && f.only === "PROFILE")) return [];
    return [{ key: f.key, rule: f.key === "jobs" && kind === "FRESHER" ? ("OPTIONAL" as const) : said }]; // a fresher may never have had one
  });
  const questions = [ours, its].flatMap((some) => some.filter((r) => r.words && r.kind).sort((a, b) => a.place - b.place)).map((r) => ({
    key: r.key, words: r.words!, hint: r.hint, kind: r.kind as QuestionKind, choices: r.choices, asks: r.asks as Kind | null, rule: set(r.key)!,
  })).filter((q) => q.rule !== "OFF");
  return { kinds: KINDS.filter((k) => !job?.takes || job.takes === k), fields: { FRESHER: asked("FRESHER"), EXPERIENCED: asked("EXPERIENCED") }, questions };
}

/** Why a question may not be asked (BR-5), or null. HR's own words, so this catches a mistake, not a trick. */
export function offLimits(words: string): string | null {
  if (/\baadhaa?r\b|\bpan (number|card|no)\b|\b(bank|account) (account|details|number)\b|\bifsc\b|\bpassport (number|no)\b/i.test(words) || /\bPAN\b/.test(words)) return "PAN, Aadhaar and bank details are asked at Joining, once someone has an offer.";
  if (/\bcurrent (salary|ctc|pay|package)\b|\blast drawn\b|\bsalary slip/i.test(words)) return "We don’t ask what people earn now.";
  if (/\bexpected (salary|ctc|pay|package)\b/i.test(words)) return "Switch on “Expected salary a year” instead. It is kept locked.";
  if (/\b(date of birth|dob|birth ?(day|date)|born|how old|age|gender|sex|married|marital|spouse|husband|wife|religion|religious|caste|sub-?caste|reservation category|sc\/st|obc|disab\w*|handicap\w*|pregnan\w*|illness\w*|diseases?|photo|photos|photograph|selfie)\b|\b(your|any|good) health\b|\bhealth (problem|issue|condition|status)|\bmedical (condition|history|problem|issue)|\b(home|residential|permanent|current|postal|full) address\b/i.test(words))
    return "This says nothing about doing the job, and asking invites a claim of unfair treatment.";
  return null;
}

/* Checking a sent form */

type Value = string | number | boolean | string[];
export type Entry = Record<string, Value>;
/** What is kept of the ready-made fields, by key, beside the five facts and the note. Empty ones are not in it. */
export type Profile = {
  headline?: string; summary?: string; skills?: string[]; cities?: string[]; permit?: string[]; notice?: "MORE" | "SERVING"; lastDay?: Day;
  jobs?: Entry[]; education?: Entry[]; itSkills?: Entry[]; projects?: Entry[]; achievements?: Entry[]; languages?: Entry[]; wanted?: Entry; careerBreak?: Entry;
};
/** With its question's words, so that changing the question changes nothing already said (BR-1). */
export type Answer = { id: string; words: string; kind: QuestionKind; value: Value };
export type Sent = { kind: Kind; facts: Facts; profile: Profile; answers: Answer[]; expectedPay: number | null; note: string | null };
/** By field: “city”, “jobs.0.title”, “answers.<key>”. */
export type Errors = Record<string, string>;

class Bad extends Error {}
const bad = (why: string): never => { throw new Bad(why); };
const ODD = "Check this.";
const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
/** Nobody types the characters taken out, and the database can't hold them. */
const clean = (s: string) => s.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "").trim();
function str(x: unknown, max: number, lines = false): string {
  if (x === undefined || x === null) return "";
  const s = typeof x === "string" ? (lines ? clean(x) : clean(x).replace(/\s+/g, " ")) : bad(ODD);
  return s.length > max ? bad(`Keep this to ${max.toLocaleString("en-IN")} characters.`) : s;
}
function chips(x: unknown, max: number): string[] {
  if (x === undefined || x === null || x === "") return [];
  const all = Array.isArray(x) ? x.slice(0, 200).map((v) => str(v, 60)).filter(Boolean) : bad(ODD);
  const once = all.filter((v, i) => all.findIndex((o) => o.toLowerCase() === v.toLowerCase()) === i);
  return once.length > max ? bad(`Keep this to ${max}.`) : once;
}
function whole(x: unknown, max: number, why: string): number | null {
  const s = str(x, 20);
  return !s ? null : /^\d+$/.test(s) && Number(s) <= max ? Number(s) : bad(why);
}
/** A web address, with https put before it where nothing is. Null: it isn't one. */
export function webAddress(s: string): string | null {
  const url = /^[a-z][a-z\d+.-]*:/i.test(s) ? s : `https://${s}`;
  if (!URL.canParse(url)) return null;
  const u = new URL(url);
  return /^https?:$/.test(u.protocol) && u.hostname.includes(".") && !u.username && !u.password ? u.href : null;
}

function part(p: Part, x: unknown, today: Day): Value | null {
  switch (p.as) {
    case "check": return x === true || null;
    case "chips": return ((c) => (c.length ? c : null))(chips(x, 20));
    case "number": return whole(x, p.max!, `Enter a number from 0 to ${p.max}.`);
    case "year": {
      const y = whole(x, 9999, "Enter a year, such as 2024.");
      return y === null || (y >= 1950 && y <= Number(today.slice(0, 4)) + 8) ? y : bad("Enter a year, such as 2024.");
    }
    case "month": {
      const s = str(x, 20);
      return !s ? null : /^\d{4}-\d{2}$/.test(s) && s >= "1950-01" && isDay(`${s}-01`) ? s : bad("Choose a month and a year.");
    }
    case "choice": return ((s) => (!s ? null : p.choices!.includes(s) ? s : bad("Choose one from the list.")))(str(x, 60));
    case "link": return ((s) => (!s ? null : webAddress(s) ?? bad("Enter a web address, such as linkedin.com/in/yourname.")))(str(x, 300));
    default: return str(x, p.max ?? (p.as === "long" ? 2000 : 120), p.as === "long") || null;
  }
}

/** One entry of a list, or a group. Null: nothing in it. */
function entry(parts: readonly Part[], x: unknown, at: string, today: Day, errors: Errors, spare: string[] = []): Entry | null {
  if (x === undefined) return null;
  if (!isObject(x)) { errors[at] = ODD; return null; }
  const out: Entry = {}, wrong: Errors = {};
  for (const p of parts) {
    try { const v = part(p, x[p.key], today); if (v !== null) out[p.key] = v; } catch (e) { if (!(e instanceof Bad)) throw e; wrong[`${at}.${p.key}`] = e.message; }
  }
  if (!Object.keys(out).length && !Object.keys(wrong).length) return null;
  for (const p of parts) if (p.needed && !spare.includes(p.key) && out[p.key] === undefined && !wrong[`${at}.${p.key}`]) wrong[`${at}.${p.key}`] = `Add ${p.label.toLowerCase()}, or remove this one.`;
  const { from, to } = out;
  if (typeof from === "string" && from > today.slice(0, 7)) wrong[`${at}.from`] = "This month hasn’t come yet.";
  else if (from !== undefined && to !== undefined && to < from) wrong[`${at}.to`] = "This is before the start.";
  Object.assign(errors, wrong);
  return out;
}

/** Newest first: what still goes on, then by its end, then by its start. Education goes by its level. */
const newest = (key: string) => (a: Entry, b: Entry) =>
  key === "education" ? LEVELS.indexOf(a.level as never) - LEVELS.indexOf(b.level as never) || Number(b.to ?? 0) - Number(a.to ?? 0)
    : key === "jobs" || key === "projects" ? String(b.to ?? (b.from ? "9999" : "")).localeCompare(String(a.to ?? (a.from ? "9999" : ""))) || String(b.from ?? "").localeCompare(String(a.from ?? "")) : 0;

function answer(q: Question, x: unknown): Value | null {
  switch (q.kind) {
    case "TEXT": return str(x, 300) || null;
    case "LONG": return str(x, 2000, true) || null;
    case "NUMBER": {
      const s = str(x, 30).replaceAll(",", "");
      return !s ? null : /^-?\d{1,12}(\.\d{1,4})?$/.test(s) ? Number(s) : bad("Enter a number.");
    }
    case "DATE": return ((s) => (!s ? null : isDay(s) ? s : bad("Enter a real date.")))(str(x, 20));
    case "YESNO": return ((s) => (!s ? null : s === "yes" ? true : s === "no" ? false : bad("Choose yes or no.")))(str(x, 10));
    case "ONE": return ((s) => (!s ? null : q.choices.includes(s) ? s : bad("Choose one from the list.")))(str(x, 200));
    case "MANY": {
      const all = x === undefined || x === null ? [] : Array.isArray(x) ? x.slice(0, 200).map((v) => str(v, 200)) : bad(ODD);
      if (all.some((v) => !q.choices.includes(v))) return bad("Choose from the list.");
      return all.length ? q.choices.filter((c) => all.includes(c)) : null;
    }
  }
}

/** The one check. Whatever the form doesn't ask is dropped without a word; whatever is wrong is said at its own field. */
export function checkForm(form: Form, sent: unknown, today: Day): { data: Sent } | { errors: Errors } {
  const x = isObject(sent) ? sent : {}, errors: Errors = {};
  const said = x.kind ?? (form.kinds.length === 1 ? form.kinds[0] : undefined), kind = form.kinds.find((k) => k === said);
  if (!kind) return { errors: { kind: said && form.kinds.length === 1 ? `This job is for ${form.kinds[0] === "FRESHER" ? "freshers" : "people with experience"}.` : "Choose Fresher or Experienced." } };
  const out: Sent = { kind, facts: { years: null, company: null, title: null, city: null, noticeDays: null }, profile: {}, answers: [], expectedPay: null, note: null }, { facts } = out;
  const profile = out.profile as Record<string, unknown>;

  /** Takes one field in; false: it's empty. */
  const take = (f: FieldDef): boolean => {
    const v = x[f.key];
    switch (f.shape) {
      case "text": case "long": {
        const s = str(v, f.max!, f.shape === "long");
        if (f.key === "city") facts.city = s || null; else if (f.key === "note") out.note = s || null; else if (s) profile[f.key] = s;
        return !!s;
      }
      case "chips": { const c = chips(v, f.max!); if (c.length) profile[f.key] = c; return c.length > 0; }
      case "years": {
        const why = "Enter years from 0 to 60, and months from 0 to 11.", y = whole(v, 60, why), m = whole(x.months, 11, why);
        if (y === null && m === null) return false;
        facts.years = Math.min(60, Math.round(((y ?? 0) + (m ?? 0) / 12) * 10) / 10);
        return true;
      }
      case "notice": {
        const s = str(v, 20);
        if (!s) return false;
        if (!Object.hasOwn(NOTICE_LABEL, s)) return bad("Choose one from the list.");
        if (s === "MORE" || s === "SERVING") profile.notice = s; // the rest the days alone say
        if (s !== "SERVING") { facts.noticeDays = s === "MORE" ? 91 : Number(s); return true; }
        const last = str(x.lastDay, 20);
        if (!isDay(last) || last < today || last > addDays(today, 365)) { errors.lastDay = "Enter your last day there, within a year from today."; return true; }
        profile.lastDay = last;
        facts.noticeDays = Math.round((Date.parse(last) - Date.parse(today)) / 86_400_000);
        return true;
      }
      case "money": {
        const s = str(v, 30).replace(/[₹,\s]/g, "");
        if (!s) return false;
        out.expectedPay = /^\d{1,10}$/.test(s) && Number(s) > 0 ? Number(s) : bad("Enter an amount in rupees, such as 6,00,000.");
        return true;
      }
      case "group": { const e = entry(f.parts!, v ?? undefined, f.key, today, errors); if (e) profile[f.key] = e; return !!e; }
      case "list": {
        if (v === undefined || v === null) return false;
        const all = Array.isArray(v) ? v : bad(ODD);
        if (all.length > f.max!) return bad(`Keep this to ${f.max}.`);
        const some = all.map((e, i) => entry(f.parts!, e ?? null, `${f.key}.${i}`, today, errors, form.spare)).filter((e): e is Entry => !!e).sort(newest(f.key));
        if (some.length) profile[f.key] = some;
        return some.length > 0 || Object.keys(errors).some((k) => k.startsWith(`${f.key}.`));
      }
    }
  };
  const attempt = (at: string, label: string, rule: Rule, go: () => boolean) => {
    try { if (!go() && rule === "REQUIRED") errors[at] = label; } catch (e) { if (!(e instanceof Bad)) throw e; errors[at] = e.message; }
  };
  for (const { key, rule } of form.fields[kind]) { const f = fieldOf(key)!; attempt(key, f.one ? `Add at least one ${f.one}.` : `${f.label} is needed.`, rule, () => take(f)); }
  const given = isObject(x.answers) ? x.answers : {};
  for (const q of form.questions) if (!q.asks || q.asks === kind) attempt(`answers.${q.key}`, "This one needs an answer.", q.rule, () => {
    const value = answer(q, Object.hasOwn(given, q.key) ? given[q.key] : undefined);
    if (value !== null) out.answers.push({ id: q.key, words: q.words, kind: q.kind, value });
    return value !== null;
  });
  if (Object.keys(errors).length) return { errors };
  const now = kind === "EXPERIENCED" ? out.profile.jobs?.[0] : undefined;
  if (now) Object.assign(facts, { title: now.title, company: now.company });
  return { data: out };
}

export const showYears = (n: number | null) => (n === null ? null : n === 0 ? "No experience" : `${n} ${n === 1 ? "year" : "years"}`);
export const showNotice = (n: number | null) => (n === null ? null : n === 0 ? "Can join at once" : `${n} ${n === 1 ? "day" : "days"}`);

/** An answer, for people to read. */
export const showAnswer = ({ kind, value }: Answer): string =>
  typeof value === "boolean" ? (value ? "Yes" : "No") : typeof value === "number" ? value.toLocaleString("en-IN", { maximumFractionDigits: 4 }) : Array.isArray(value) ? value.join(", ") : kind === "DATE" ? showDay(value) : value;
