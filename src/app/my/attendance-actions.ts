"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/app/console/actions";
import { CONSOLE_ROLES } from "@/lib/access";
import { answerFixes, askLieu, askTimes, cancelFix } from "@/lib/attendance/fixes";
import { timesFrom } from "@/lib/attendance/form";
import { requireRole } from "@/lib/auth";
import { viewerFor } from "@/lib/people/access";
import { Refused } from "@/lib/people/changes";
import { day, text } from "@/lib/people/form";
import { requireEmployee } from "@/lib/people/guard";

/* Corrections to one's own days, and answering those of others. src/lib/attendance/fixes.ts decides whose is whose; HR answers through these too. */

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
export async function answerCorrections(ids: string[], yes: boolean, reason: string): Promise<ActionResult> {
  const v = await viewerFor(await requireRole(...CONSOLE_ROLES, "CANDIDATE", "EMPLOYEE"));
  return said(async () => {
    const r = await answerFixes(v, (Array.isArray(ids) ? ids : []).slice(0, 200).map(String), yes === true, String(reason ?? "").slice(0, 500));
    if (r.refused.length) throw new Refused(`${r.done ? `${r.done} answered. ` : ""}${r.refused.length > 1 ? `${r.refused.length} could not be: ` : ""}${r.refused[0].why}`);
    return yes ? (r.done === 1 ? "Approved." : `${r.done} approved.`) : "Turned down.";
  });
}
