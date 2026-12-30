"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { HIRING_ROLES } from "@/lib/access";
import { requireRole } from "@/lib/auth";
import { companyId, prisma } from "@/lib/db";
import { AT_ONCE, deleteApplicants, newStatusLink, notSamePerson, samePerson, setEmail } from "@/lib/openings/applicants";
import { addByHand } from "@/lib/openings/apply";
import { addKept } from "@/lib/openings/closing";
import { moveIn, turnDown, unanswered, undoTurnDown } from "@/lib/openings/deciding";
import { saveOpening, setOpeningState } from "@/lib/openings/openings";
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

/* Openings are for Company Admin and every HR user. The rules are in src/lib/openings. */

async function stay(work: (actor: Actor) => Promise<ActionResult>): Promise<ActionResult> {
  const u = await requireRole(...HIRING_ROLES);
  let done: ActionResult;
  try {
    done = await work({ id: u.id, today: await companyToday() });
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    return { error: e.message };
  }
  revalidatePath("/console/openings", "layout");
  return done;
}
async function change(work: (actor: Actor) => Promise<string>): Promise<ActionResult> {
  let to = "";
  const r = await stay(async (actor) => { to = await work(actor); return undefined; });
  if (r?.error) return r;
  redirect(to);
}
const page = (id: string) => `/console/openings/${encodeURIComponent(id)}?saved=1`;
const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;

export async function keepOpening(_: ActionResult, f: FormData): Promise<ActionResult> {
  return change(async (actor) => page(await saveOpening(actor, text(f, "id", 64) || null, {
    title: text(f, "title", 500), roleId: text(f, "roleId", 64), description: text(f, "description", 20_000),
    entityId: text(f, "LEGAL_ENTITY", 64) || null, locationId: text(f, "LOCATION", 64) || null, departmentId: text(f, "DEPARTMENT", 64) || null,
    employmentType: (text(f, "EMPLOYMENT_TYPE", 20) || null) as EmploymentType | null, places: Number(text(f, "places", 9)), lastDay: optionalDay(f, "lastDay", "the last day to apply"),
  })));
}

export async function moveOpening(_: ActionResult, f: FormData): Promise<ActionResult> {
  return change(async (actor) => {
    const id = text(f, "id", 64);
    await setOpeningState(actor, id, OPENING_STATES.find((s) => s === f.get("to")) ?? refuse(WRONG));
    return page(id);
  });
}

/* The people who applied */

export async function addApplicant(_: ActionResult, f: FormData): Promise<ActionResult> {
  return change(async (actor) => {
    const id = text(f, "id", 64);
    return `/console/openings/${encodeURIComponent(id)}/${await addByHand(actor, id, f)}`;
  });
}

const chosen = z.object({ openingId: z.string().max(64), ids: z.array(z.string().max(64)).min(1).max(AT_ONCE), to: z.enum(["down", "back", "delete"]), reason: z.string().max(20).optional(), note: z.string().max(1000).optional() });
export async function decideApplicants(input: unknown): Promise<ActionResult> {
  return stay(async (actor) => {
    const p = chosen.safeParse(input);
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
  return stay(async (actor) => {
    const id = text(f, "id", 64);
    const waiting = await unanswered(id);
    const mine = new Set((await yours(actor.id, { applications: waiting })).map((a) => a.id)); // left out, since nobody can untick them here
    const { done } = await turnDown(actor, id, waiting.filter((a) => !mine.has(a)), "FILLED", "", true);
    return { ok: true, message: `${people(done)} turned down.${mine.size ? ` ${people(mine.size)} left for someone else in HR, because you referred them or it’s your own application.` : ""}` };
  });
}

/** Someone who said yes to being kept goes into another job (hiring-plan FR-A6). */
export async function addKeptPerson(_: ActionResult, f: FormData): Promise<ActionResult> {
  return change(async (actor) => {
    const to = text(f, "openingId", 64) || refuse("Choose a job.");
    return `/console/openings/${encodeURIComponent(to)}/${await addKept(actor, text(f, "id", 64), to)}`;
  });
}

/** Each ticked value is an application, and for an account that exists also that account: ticking it says it is the same person. */
export async function moveApplicants(_: ActionResult, f: FormData): Promise<ActionResult> {
  return stay(async (actor) => {
    const id = text(f, "id", 64);
    const picks = f.getAll("person").map((v) => { const [a, confirmedAccountId] = String(v).split(" "); return { id: a, confirmedAccountId }; });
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
  return stay(async (actor) => { await setEmail(actor, text(f, "id", 64), email(f, "email") ?? refuse("Enter their email.")); return { ok: true, message: "Email added." }; });
}

export async function saveReferrer(_: ActionResult, f: FormData): Promise<ActionResult> {
  return stay(async (actor) => { await correctReferrer(actor, text(f, "id", 64), text(f, "who", 200), text(f, "reason", 500)); return { ok: true, message: "Saved." }; });
}

/** `otherId` null: this application is someone else's after all. */
export async function markSame(id: string, otherId: string | null): Promise<ActionResult> {
  return stay(async (actor) => {
    if (typeof id !== "string" || (otherId !== null && typeof otherId !== "string")) return { error: WRONG };
    await (otherId === null ? notSamePerson(actor, id) : samePerson(actor, id, otherId));
    return { ok: true };
  });
}

export async function giveStatusLink(_: ActionResult, f: FormData): Promise<ActionResult> {
  return stay(async (actor) => {
    const code = await newStatusLink(actor, text(f, "id", 64));
    const { slug } = await prisma.company.findUniqueOrThrow({ where: { id: companyId() }, select: { slug: true } });
    return { ok: true, data: { link: `${await getBaseUrl()}/c/${slug}/application/${code}` } };
  });
}
