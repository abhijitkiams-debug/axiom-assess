"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { HIRING_ROLES } from "@/lib/access";
import { reachesPerson } from "@/lib/access-server";
import { requireAccess, type SessionUser } from "@/lib/auth";
import { QUESTION_LABEL, RULE_LABEL, type QuestionKind, type Rule } from "@/lib/candidates/form";
import { saveForm } from "@/lib/candidates/settings";
import { companyId, prisma } from "@/lib/db";
import { AT_ONCE, deleteApplicants, newStatusLink, notSamePerson, samePerson, setEmail } from "@/lib/openings/applicants";
import { addKept } from "@/lib/openings/closing";
import { moveIn, turnDown, unanswered, undoTurnDown } from "@/lib/openings/deciding";
import { saveOpening, setOpeningState } from "@/lib/openings/openings";
import { reachesApplications, reachesOpening, startsOpenings } from "@/lib/openings/reach";
import { correctReferrer, yours } from "@/lib/openings/referrals";
import { OPENING_STATES } from "@/lib/openings/state";
import { companyToday } from "@/lib/people/access";
import { Refused, type Actor } from "@/lib/people/changes";
import type { EmploymentType } from "@/lib/people/fields";
import { email, optionalDay, refuse, text } from "@/lib/people/form";
import { getBaseUrl } from "@/lib/settings";
import { writeSheet } from "@/lib/sheets";
import type { ActionResult } from "./actions";

const WRONG = "That didn’t work. Reload the page and try again.";

/* Openings are for Company Admin, every HR user, and a company-made role that manages openings, in those it reaches. The rules are in src/lib/openings. */

/** Each action says whose opening or applicants it touches, before anything else. */
type Of = { opening: string } | { applications: string[] } | "new";
async function stay(of: Of, work: (actor: Actor, u: SessionUser) => Promise<ActionResult>): Promise<ActionResult> {
  const u = await requireAccess("OPENINGS", "MANAGE", ...HIRING_ROLES);
  let done: ActionResult;
  try {
    if (!(of === "new" ? startsOpenings(u) : "opening" in of ? await reachesOpening(u, of.opening, "MANAGE") : await reachesApplications(u, of.applications, "MANAGE"))) throw new Refused(of === "new" ? "Only someone with every opening can do that." : `${"opening" in of ? "Opening" : "Application"} not found. Reload the page.`);
    done = await work({ id: u.id, today: await companyToday() }, u);
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    return { error: e.message };
  }
  revalidatePath("/console/openings", "layout");
  return done;
}
async function change(of: Of, work: (actor: Actor, u: SessionUser) => Promise<string>): Promise<ActionResult> {
  let to = "";
  const r = await stay(of, async (actor, u) => { to = await work(actor, u); return undefined; });
  if (r?.error) return r;
  redirect(to);
}
const page = (id: string) => `/console/openings/${encodeURIComponent(id)}?saved=1`;
const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;

const years = (f: FormData, k: string) => ((s) => (s ? Number(s) : null))(text(f, k, 9));
export async function keepOpening(_: ActionResult, f: FormData): Promise<ActionResult> {
  const id = text(f, "id", 64) || null;
  return change(id ? { opening: id } : "new", async (actor) => page(await saveOpening(actor, id, {
    title: text(f, "title", 500), roleId: text(f, "roleId", 64), description: text(f, "description", 20_000),
    entityId: text(f, "LEGAL_ENTITY", 64) || null, locationId: text(f, "LOCATION", 64) || null, departmentId: text(f, "DEPARTMENT", 64) || null,
    employmentType: (text(f, "EMPLOYMENT_TYPE", 20) || null) as EmploymentType | null, places: Number(text(f, "places", 9)), lastDay: optionalDay(f, "lastDay", "the last day to apply"),
    facts: {
      takes: text(f, "takes", 20) || null, yearsFrom: years(f, "yearsFrom"), yearsTo: years(f, "yearsTo"), workMode: text(f, "workMode", 20) || null,
      skills: text(f, "skills", 2000).split(","), education: text(f, "education", 500), payShown: text(f, "payShown", 500),
    },
  })));
}

export async function moveOpening(_: ActionResult, f: FormData): Promise<ActionResult> {
  const id = text(f, "id", 64);
  return change({ opening: id }, async (actor) => {
    await setOpeningState(actor, id, OPENING_STATES.find((s) => s === f.get("to")) ?? refuse(WRONG));
    return page(id);
  });
}

const rule = z.enum(Object.keys(RULE_LABEL) as [Rule, ...Rule[]]), words = z.string().max(2200);
const FORM = z.object({
  profiles: z.boolean(), rules: z.record(z.string().max(80), rule.nullable()), retire: z.array(z.string().max(80)).max(50),
  questions: z.array(z.object({ key: z.string().max(80).nullable(), words, hint: words, kind: z.enum(Object.keys(QUESTION_LABEL) as [QuestionKind, ...QuestionKind[]]), choices: z.array(words).max(200), asks: z.enum(["FRESHER", "EXPERIENCED"]).nullable(), rule })).max(50),
});
/** What the application form asks: of everyone, or for the job named (BR-6). */
export async function keepForm(_: ActionResult, f: FormData): Promise<ActionResult> {
  const id = text(f, "id", 64) || null;
  return change(id ? { opening: id } : "new", async (actor) => {
    let sent: unknown;
    try { sent = JSON.parse(text(f, "form", 200_000)); } catch (e) { if (e instanceof Refused) throw e; }
    const form = FORM.safeParse(sent);
    await saveForm(actor, id, form.success ? form.data : refuse(WRONG));
    return `/console/openings/${id ? `${encodeURIComponent(id)}/` : ""}form?saved=1`;
  });
}

/* The people who applied */

const chosen = z.object({ openingId: z.string().max(64), ids: z.array(z.string().max(64)).min(1).max(AT_ONCE), to: z.enum(["down", "back", "delete"]), reason: z.string().max(20).optional(), note: z.string().max(1000).optional() });
export async function decideApplicants(input: unknown): Promise<ActionResult> {
  const p = chosen.safeParse(input);
  return stay({ opening: p.data?.openingId ?? "" }, async (actor) => {
    if (!p.success) return { error: WRONG };
    const { openingId, ids, to, reason = "", note } = p.data;
    if (to === "back") return { ok: true, message: `${people(await undoTurnDown(actor, openingId, ids))} back where they were.` };
    if (to === "delete") return { ok: true, message: `${people(await deleteApplicants(actor, openingId, ids))} deleted.` };
    const { done, offered } = await turnDown(actor, openingId, ids, reason, note);
    return { ok: true, message: `${people(done)} turned down.${offered ? ` ${people(offered)} left as they are: end their offer first.` : ""}` };
  });
}

/** Once the job is closed (FR-A17). */
export async function answerEveryone(_: ActionResult, f: FormData): Promise<ActionResult> {
  const id = text(f, "id", 64);
  return stay({ opening: id }, async (actor) => {
    const waiting = await unanswered(id);
    const mine = new Set((await yours(actor.id, { applications: waiting })).map((a) => a.id)); // left out, since nobody can untick them here
    const { done } = await turnDown(actor, id, waiting.filter((a) => !mine.has(a)), "FILLED", "", true);
    return { ok: true, message: `${people(done)} turned down.${mine.size ? ` ${people(mine.size)} left for someone else in HR, because you referred them or it’s your own application.` : ""}` };
  });
}

/** Someone who said yes to being kept goes into another job (hiring-plan FR-A6). */
export async function addKeptPerson(_: ActionResult, f: FormData): Promise<ActionResult> {
  const id = text(f, "id", 64);
  return change({ applications: [id] }, async (actor, u) => {
    const to = text(f, "openingId", 64) || refuse("Choose a job.");
    if (!(await reachesOpening(u, to, "MANAGE"))) refuse("Choose a job.");
    return `/console/openings/${encodeURIComponent(to)}/${await addKept(actor, id, to)}`;
  });
}

async function mayJoin(u: SessionUser, openingId: string, picks: { id: string; confirmedAccountId?: string }[]): Promise<boolean> {
  const byHand = new Set((await prisma.application.findMany({ where: { id: { in: picks.map((p) => p.id) }, openingId, addedById: { not: null } }, select: { id: true } })).map((a) => a.id));
  return (await Promise.all(picks.map((p) => !p.confirmedAccountId || !byHand.has(p.id) || reachesPerson(u, p.confirmedAccountId)))).every(Boolean);
}

/** Each ticked value is an application, and for an account that exists also that account: ticking it says it is the same person. */
export async function moveApplicants(_: ActionResult, f: FormData): Promise<ActionResult> {
  const id = text(f, "id", 64);
  return stay({ opening: id }, async (actor, u) => {
    const picks = f.getAll("person").map((v) => { const [a, confirmedAccountId] = String(v).split(" "); return { id: a, confirmedAccountId }; });
    // Typing a candidate's email and moving them in would open their whole record. So where somebody added the applicant by hand, whoever doesn't reach that candidate yet can't.
    if (u.role === "STAFF" && !(await mayJoin(u, id, picks))) return { error: "Someone here already has an account you don’t have access to. Ask HR to move them in." };
    const { moved, failed } = await moveIn(actor, id, picks, f.get("late") === "yes");
    const names = new Map((await prisma.application.findMany({ where: { id: { in: failed.map((x) => x.id) } }, select: { id: true, name: true } })).map((a) => [a.id, a.name]));
    const why = failed.map((x) => `${names.get(x.id) ?? "Someone"}: ${x.why}`).join("\n");
    if (!moved.length) return { error: why };
    const [base, job, company] = await Promise.all([getBaseUrl(), prisma.opening.findUniqueOrThrow({ where: { id }, select: { drive: { select: { title: true } } } }), prisma.company.findUniqueOrThrow({ where: { id: companyId() }, select: { name: true } })]);
    const message = (m: (typeof moved)[number]) => `Hello ${m.name}, you have moved to the next step for ${job.drive.title} at ${company.name}. Sign in at ${base}/login with ${m.email} and ${m.password ? `this one-time password: ${m.password} You will choose your own after that.` : "the password you already use."}`;
    const file = await writeSheet(["Name", "Signs in with", "One-time password", "Message to send"], moved.map((m) => [m.name, m.email, m.password ?? "", message(m)]));
    return { ok: true, message: [`${people(moved.length)} moved to round 1.`, ...(why ? ["Not moved:", why] : [])].join("\n"), data: { file: file.toString("base64") } };
  });
}

export async function addApplicantEmail(_: ActionResult, f: FormData): Promise<ActionResult> {
  const id = text(f, "id", 64);
  return stay({ applications: [id] }, async (actor) => { await setEmail(actor, id, email(f, "email") ?? refuse("Enter their email.")); return { ok: true, message: "Email added." }; });
}

export async function saveReferrer(_: ActionResult, f: FormData): Promise<ActionResult> {
  const id = text(f, "id", 64);
  return stay({ applications: [id] }, async (actor) => { await correctReferrer(actor, id,text(f, "who", 200), text(f, "reason", 500)); return { ok: true, message: "Saved." }; });
}

/** `otherId` null: this application is someone else's after all. */
export async function markSame(id: string, otherId: string | null): Promise<ActionResult> {
  if (typeof id !== "string" || (otherId !== null && typeof otherId !== "string")) return { error: WRONG };
  return stay({ applications: [id] }, async (actor) => {
    await (otherId === null ? notSamePerson(actor, id) : samePerson(actor, id, otherId));
    return { ok: true };
  });
}

export async function giveStatusLink(_: ActionResult, f: FormData): Promise<ActionResult> {
  const id = text(f, "id", 64);
  return stay({ applications: [id] }, async (actor) => {
    const code = await newStatusLink(actor, id);
    const { slug } = await prisma.company.findUniqueOrThrow({ where: { id: companyId() }, select: { slug: true } });
    return { ok: true, data: { link: `${await getBaseUrl()}/c/${slug}/application/${code}` } };
  });
}
