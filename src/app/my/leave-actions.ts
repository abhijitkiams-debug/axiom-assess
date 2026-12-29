"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/app/console/actions";
import { CONSOLE_ROLES } from "@/lib/access";
import { requireRole } from "@/lib/auth";
import { pickHoliday } from "@/lib/leave/entries";
import { askFrom } from "@/lib/leave/form";
import { answer, answerCancel, ask, cancelLeave, plan, recount, type Plan } from "@/lib/leave/requests";
import { viewerFor, type Viewer } from "@/lib/people/access";
import { Refused } from "@/lib/people/changes";
import { optionalDay, text } from "@/lib/people/form";
import { requireEmployee } from "@/lib/people/guard";

/* Someone's own leave, and answering for those under them. src/lib/leave decides whose is whose; HR answers through these too. */

async function said(work: () => Promise<string>): Promise<ActionResult> {
  try {
    return { ok: true, message: await work() };
  } catch (e) {
    if (e instanceof Refused) return { error: e.message };
    throw e;
  } finally {
    // Also after a no: of several requests, some may have been answered.
    for (const path of ["/my", "/console"]) revalidatePath(path, "layout");
  }
}
const anyone = async (): Promise<Viewer> => viewerFor(await requireRole(...CONSOLE_ROLES, "CANDIDATE", "EMPLOYEE"));

export async function planMyLeave(f: FormData): Promise<Plan | { error: string }> {
  const { viewer } = await requireEmployee();
  try { return await plan(viewer, askFrom(f)); } catch (e) { if (e instanceof Refused) return { error: e.message }; throw e; }
}
export async function askForLeave(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer } = await requireEmployee();
  return said(async () => { await ask(viewer, askFrom(f)); return "Asked. You see the answer here."; });
}
export async function takeHoliday(id: string, take: boolean): Promise<ActionResult> {
  const { viewer, id: me } = await requireEmployee();
  return said(async () => { await pickHoliday(viewer, String(id), take === true); await recount(viewer.today, [me]); return "Saved."; });
}

/** One's own, or someone's by HR. */
export async function cancelLeaveRequest(_: ActionResult, f: FormData): Promise<ActionResult> {
  const v = await anyone();
  return said(async () => (await cancelLeave(v, text(f, "id", 64), optionalDay(f, "from", "the first day to give back") ?? undefined)) === "asked" ? "Asked. The days go back once this is agreed." : "Cancelled. The days are back.");
}
export async function answerLeave(ids: string[], yes: boolean, reason: string): Promise<ActionResult> {
  const v = await anyone();
  return said(async () => {
    const all = (Array.isArray(ids) ? ids : []).slice(0, 200).map(String);
    const r = await answer(v, all, yes === true, String(reason ?? "").slice(0, 501));
    if (r.refused.length) throw new Refused(`${r.done ? `${r.done} answered. ` : ""}${[...new Set(r.refused.map((x) => x.why))].join(" ")}`);
    if (r.toHr) return `Agreed. ${r.toHr === 1 ? "One goes" : `${r.toHr} go`} on to HR, because they are leaving.${r.done > r.toHr ? ` ${r.done - r.toHr} approved.` : ""}`;
    return yes ? `${r.done === 1 ? "Approved." : `${r.done} approved.`}` : "Turned down.";
  });
}
export async function answerLeaveCancel(id: string, yes: boolean): Promise<ActionResult> {
  const v = await anyone();
  return said(async () => { await answerCancel(v, String(id), yes === true); return yes ? "Agreed. The days are back." : "Not agreed. The leave stays."; });
}
