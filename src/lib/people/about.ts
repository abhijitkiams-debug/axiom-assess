/**
 * What an employee says about themself (employee-profile FR-4 to FR-6, DESIGN section 3): the sections of the application form, without what was only for
 * the job they applied for. Theirs and HR's to change; a manager or a colleague doesn't find it. Here too one function says who may: `about`.
 */
import { isDeepStrictEqual } from "node:util";
import { Prisma } from "@prisma/client";
import { isHiringAdmin } from "../access";
import { checkForm, webAddress, type Entry, type Errors, type Form } from "../candidates/form";
import { prisma } from "../db";
import { hasAadhaar, noAadhaar } from "../field/identity";
import type { Who } from "../field/papers";
import { may } from "../modules";
import { findPerson, mayManage, viewerFor } from "./access";
import { log, peopleWrite, Refused, Stale, type Actor, type Tx } from "./changes";
import type { Day } from "./fields";
import { ABOUT, isLinkedIn, LINKS, SPARE, type About } from "./look";

const FORM: Form = { kinds: ["EXPERIENCED"], fields: { FRESHER: [], EXPERIENCED: ABOUT.map((key) => ({ key, rule: "OPTIONAL" })) }, questions: [], spare: SPARE };
const NOT_FOUND = "Employee not found.";

const texts = (x: unknown): string[] => (typeof x === "string" ? [x] : typeof x === "object" && x !== null ? Object.values(x).flatMap(texts) : []);
/** LinkedIn first. */
const inOrder = (links: string[]) => [...new Set(links)].sort((a, b) => Number(isLinkedIn(b)) - Number(isLinkedIn(a)));

/** The one check of what was typed. */
function aboutFrom(typed: unknown, today: Day): { about: About } | { errors: Errors } {
  const r = checkForm(FORM, typed, today), errors: Errors = "errors" in r ? r.errors : {};
  const given = (typed as { links?: unknown } | null)?.links, all = (Array.isArray(given) ? given : []).slice(0, 100).map((l) => (typeof l === "string" ? l.trim() : ""));
  const links = all.flatMap((l, i) => {
    const url = l && l.length <= 300 ? webAddress(l) : null;
    if (l && !url) errors[`links.${i}`] = "Enter a web address, such as linkedin.com/in/yourname.";
    return url ? [url] : [];
  });
  if (all.filter(Boolean).length > LINKS) errors.links = `Keep this to ${LINKS}.`;
  if (Object.keys(errors).length || !("data" in r)) return { errors };
  return { about: { ...r.data.profile, ...(links.length && { links: inOrder(links) }) } };
}

async function mine(u: Who, id: string) {
  const v = await viewerFor(u, undefined, "EMPLOYEES"), p = await findPerson(v, id, "full"), own = v.employeeId === id;
  return p && (own || mayManage(v, p)) ? { own, today: v.today, edits: own || isHiringAdmin(u) || may(u, "EMPLOYEES", "MANAGE") } : null;
}

/** Null: it isn't the reader's. Version 0: nothing was saved yet. `fillable`: HR may copy what the linked candidate told us. */
export async function aboutOf(u: Who, id: string): Promise<{ about: About; version: number; updated: Date | null; edits: boolean; fillable: boolean } | null> {
  const a = await mine(u, id);
  if (!a) return null;
  const row = await prisma.employeeProfile.findUnique({ where: { employeeId: id } }), about = (row?.profile ?? {}) as About, hr = a.edits && !a.own && !Object.keys(about).length;
  return { about, version: row?.version ?? 0, updated: row?.updatedAt ?? null, edits: a.edits, fillable: hr && !!(await told(prisma, await candidateOf(id))) };
}

/** From the version they saw. Returns what is wrong, by field, or null. */
export async function saveAbout(u: Who, id: string, version: number, typed: unknown): Promise<Errors | null> {
  const a = await mine(u, id); // before the lock: it needs a connection of its own
  if (!a?.edits) throw new Refused(NOT_FOUND);
  const r = aboutFrom(typed, a.today);
  if ("errors" in r) return r.errors;
  noAadhaar(...texts(r.about));
  return peopleWrite(async (tx) => {
    const was = await tx.employeeProfile.findUnique({ where: { employeeId: id } });
    if ((was?.version ?? 0) !== version) throw new Stale("Someone else changed this while you were editing. Copy what you wrote, reload the page and add it there.");
    await put(tx, id, r.about);
    const fields = [...ABOUT, "links" as const].filter((k) => !isDeepStrictEqual(r.about[k], (was?.profile as About | undefined)?.[k])); // the database keeps the parts of an entry in an order of its own
    await log(tx, { id: u.id, today: a.today }, "about.edit", id, { fields });
    return null;
  });
}
const put = (tx: Tx, employeeId: string, about: About, fromId?: string | null) => {
  const data = { profile: about as Prisma.InputJsonObject, ...(fromId !== undefined && { fromId }) };
  return tx.employeeProfile.upsert({ where: { employeeId }, create: { employeeId, ...data }, update: { ...data, version: { increment: 1 } }, select: { employeeId: true } });
};

/* What they told us before */

const candidateOf = async (id: string) => (await prisma.employee.findUnique({ where: { id }, select: { candidateId: true } }))?.candidateId ?? null;
/** A month as people write it in their own profile, such as “Jun 2024”. */
const month = (s: string) => { const t = /^\d{4}-\d{2}$/.test(s) ? Date.parse(`${s}-01`) : /^[a-z]{3,9}\.? \d{4}$/i.test(s) ? Date.parse(`1 ${s} UTC`) : NaN; return Number.isNaN(t) ? undefined : new Date(t).toISOString().slice(0, 7); };
const without = (e: Record<string, unknown>) => Object.fromEntries(Object.entries(e).filter(([, v]) => v !== undefined && v !== null && v !== "")) as Entry;

/** What a candidate sent with their application, for this job first and else the newest; or a student's own profile. Null: nothing. A text with a whole Aadhaar number in it stays behind. */
async function told(tx: Tx | typeof prisma, candidateId: string | null, driveId?: string | null): Promise<{ about: About; fromId: string | null } | null> {
  if (!candidateId) return null;
  const sent = await tx.application.findMany({ where: { userId: candidateId, sameAsId: null }, orderBy: [{ createdAt: "desc" }, { id: "asc" }], select: { id: true, profile: true, link: true, opening: { select: { driveId: true } } } });
  const kept = (x: Record<string, unknown>, links: string[]): About | null => {
    const clean = links.flatMap((l) => webAddress(l) ?? []).filter((l) => !hasAadhaar(l)).slice(0, LINKS);
    const about = { ...Object.fromEntries(ABOUT.flatMap((k) => (x[k] === undefined || texts(x[k]).some(hasAadhaar) ? [] : [[k, x[k]]]))), ...(clean.length && { links: inOrder(clean) }) };
    return Object.keys(about).length ? about : null;
  };
  const p = await tx.candidateProfile.findUnique({ where: { userId: candidateId } }), list = (x: unknown) => (Array.isArray(x) ? x : []);
  for (const a of sent.sort((x, y) => Number(y.opening.driveId === driveId) - Number(x.opening.driveId === driveId))) {
    const about = kept((a.profile ?? {}) as Record<string, unknown>, a.link ? [a.link] : a.profile ? list(p?.links) : []); // the form of today asks for no link
    if (about) return { about, fromId: a.id };
  }
  if (!p) return null;
  const some = <T>(x: T[]) => (x.length ? x : undefined);
  const about = kept({
    summary: p.summary || undefined, skills: some(list(p.skills).slice(0, 20)),
    education: some(list(p.education).map((e) => without({ subject: [e.degree, e.field].filter(Boolean).join(", "), institute: e.institution, marks: e.score, from: e.startYear, to: e.endYear }))),
    jobs: some(list(p.experience).map((e) => without({ title: e.title, company: e.organisation, from: month(e.start ?? ""), to: month(e.end ?? ""), about: e.description }))),
  }, list(p.links));
  return about && { about, fromId: null };
}

/** On the joining day, and when HR says so later. False: there is an About already, or nothing to fill it with. */
export async function fillAbout(tx: Tx, actor: Actor, employeeId: string, candidateId: string, driveId?: string | null): Promise<boolean> {
  const was = await tx.employeeProfile.findUnique({ where: { employeeId }, select: { profile: true } });
  const from = was && Object.keys(was.profile as object).length ? null : await told(tx, candidateId, driveId);
  if (!from) return false;
  await put(tx, employeeId, from.about, from.fromId);
  await log(tx, actor, "about.fill", employeeId, { from: from.fromId ?? "profile" });
  return true;
}
export async function fillFromCandidate(u: Who, id: string): Promise<void> {
  const a = await mine(u, id), candidateId = await candidateOf(id);
  if (!a?.edits || a.own || !candidateId) throw new Refused(NOT_FOUND);
  await peopleWrite(async (tx) => {
    if (!(await fillAbout(tx, { id: u.id, today: a.today }, id, candidateId))) throw new Refused("There is something here already, or nothing to copy. Reload the page.");
  });
}
