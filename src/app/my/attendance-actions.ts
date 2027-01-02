"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/app/console/actions";
import { CONSOLE_ROLES } from "@/lib/access";
import { answerFixes, askLieu, askTimes, cancelFix } from "@/lib/attendance/fixes";
import { timesFrom } from "@/lib/attendance/form";
import { answerOvertime } from "@/lib/attendance/overtime";
import { agreeSwap, answerSwaps, askSwap, cancelSwap, fillWeek, publishWeek, saveWeek, type Change } from "@/lib/attendance/rosters";
import { requireRole } from "@/lib/auth";
import { viewerFor, viewerWith } from "@/lib/people/access";
import { Refused } from "@/lib/people/changes";
import { day, text } from "@/lib/people/form";
import { requireEmployee } from "@/lib/people/guard";
import { rateLimit } from "@/lib/ratelimit";

/* One's own days: corrections and swaps. Those of others: answers and rosters. src/lib/attendance decides whose is whose; HR uses these too. */

async function said(work: () => Promise<string>): Promise<ActionResult> {
  try {
    return { ok: true, message: await work() };
  } catch (e) {
    if (e instanceof Refused) return { error: e.message };
    throw e;
  } finally {
    // Also after a no: of several, some may have been answered.
    for (const path of ["/my", "/console"]) revalidatePath(path, "layout");
  }
}

export async function askCorrection(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer } = await requireEmployee();
  return said(async () => { await askTimes(viewer, { day: day(f, "day", "the day"), ...timesFrom(f) }, text(f, "reason", 500)); return "Asked. You see the answer here."; });
}
export async function askDayBack(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer } = await requireEmployee();
  return said(async () => { await askLieu(viewer, { day: day(f, "day", "the day"), amount: Number(text(f, "amount", 3)), typeId: text(f, "typeId", 64) }, text(f, "reason", 500)); return "Asked. You see the answer here."; });
}
export async function cancelCorrection(id: string): Promise<ActionResult> {
  const { viewer } = await requireEmployee();
  return said(async () => { await cancelFix(viewer, String(id)); return "Cancelled."; });
}
export async function askToSwap(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer } = await requireEmployee();
  return said(async () => {
    if (!(await rateLimit(`swap:${viewer.userId}`, 30, 3_600_000))) throw new Refused("That is a lot of swaps. Try again in an hour.");
    await askSwap(viewer, day(f, "day", "the day"), text(f, "with", 64));
    return "Asked. Once they agree, your manager approves.";
  });
}
export async function agreeToSwap(id: string, yes: boolean): Promise<ActionResult> {
  const { viewer } = await requireEmployee();
  return said(async () => { await agreeSwap(viewer, String(id), yes === true); return yes ? "Agreed. It now waits for approval." : "Turned down."; });
}
export async function dropSwap(id: string): Promise<ActionResult> {
  const { viewer } = await requireEmployee();
  return said(async () => { await cancelSwap(viewer, String(id)); return "Cancelled."; });
}

/* ------------------------------ For managers and HR ------------------------------ */

const answering = async () => viewerFor(await requireRole(...CONSOLE_ROLES, "CANDIDATE", "EMPLOYEE"));
/** A roster is work, not an answer, so a company-made role with Time and leave may make it. */
const rostering = async () => viewerWith(await requireRole(...CONSOLE_ROLES, "CANDIDATE", "EMPLOYEE"), "TIME");
async function answered(ids: string[], yes: boolean, work: (ids: string[]) => Promise<{ done: number; refused: { why: string }[] }>): Promise<ActionResult> {
  return said(async () => {
    const r = await work((Array.isArray(ids) ? ids : []).slice(0, 200).map(String));
    if (r.refused.length) throw new Refused(`${r.done ? `${r.done} answered. ` : ""}${r.refused.length > 1 ? `${r.refused.length} could not be: ` : ""}${r.refused[0].why}`);
    return yes ? (r.done === 1 ? "Approved." : `${r.done} approved.`) : "Turned down.";
  });
}
const reasonOf = (x: unknown) => String(x ?? "").slice(0, 500);

export async function answerCorrections(ids: string[], yes: boolean, reason: string): Promise<ActionResult> {
  const v = await answering();
  return answered(ids, yes, (all) => answerFixes(v, all, yes === true, reasonOf(reason)));
}
export async function answerSwapped(ids: string[], yes: boolean, reason: string): Promise<ActionResult> {
  const v = await answering();
  return answered(ids, yes, (all) => answerSwaps(v, all, yes === true, reasonOf(reason)));
}
/** Each id: the person, the day, and the minutes and the answer the page showed. */
export async function answerExtra(ids: string[], yes: boolean): Promise<ActionResult> {
  const v = await answering();
  return answered(ids, yes, (all) => answerOvertime(v, all.map((id) => { const [employeeId, on = "", minutes, was] = id.split(" "); return { employeeId, day: on, minutes: Number(minutes), was: was === "APPROVED" || was === "DECLINED" ? was : null }; }), yes === true));
}

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
export async function fillRoster(team: string, monday: string): Promise<ActionResult> {
  const v = await rostering();
  return said(async () => `${days(await fillWeek(v, String(team), String(monday)))} filled. Only you and others who make this roster see them until you publish.`);
}
export async function saveRoster(team: string, monday: string, changes: Change[]): Promise<ActionResult> {
  const v = await rostering();
  return said(async () => {
    const all = (Array.isArray(changes) ? changes : []).map((c): Change => ({ employeeId: String(c?.employeeId), day: String(c?.day), was: String(c?.was), to: c?.to ? { work: Number(c.to.work), shiftId: c.to.shiftId ? String(c.to.shiftId) : null } : null }));
    return `${days(await saveWeek(v, String(team), String(monday), all))} saved.`;
  });
}
export async function publishRoster(team: string, monday: string): Promise<ActionResult> {
  const v = await rostering();
  return said(async () => `${days(await publishWeek(v, String(team), String(monday)))} published.`);
}
