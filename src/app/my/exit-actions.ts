"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionResult } from "@/app/console/actions";
import { CONSOLE_ROLES } from "@/lib/access";
import { requireRole } from "@/lib/auth";
import { resign, tickExitTask, withdraw } from "@/lib/exit/exits";
import { giveView } from "@/lib/exit/probation";
import { viewerWith } from "@/lib/people/access";
import { Refused } from "@/lib/people/changes";
import { day, text } from "@/lib/people/form";
import { requireEmployee } from "@/lib/people/guard";

/* Someone's own resignation, their view on whoever reports to them, and their tasks for people who leave. src/lib/exit decides what is theirs. */

async function said(message: string, work: () => Promise<unknown>): Promise<ActionResult> {
  try {
    await work();
  } catch (e) {
    if (e instanceof Refused) return { error: e.message };
    throw e;
  } finally {
    for (const path of ["/my", "/console"]) revalidatePath(path, "layout");
  }
  return { ok: true, message };
}

export async function sendResignation(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer } = await requireEmployee();
  const password = String(f.get("password") ?? "").slice(0, 200); // as typed, spaces and all
  return said("Sent. Your manager and HR can see it now.", async () => resign(viewer, { lastDay: day(f, "lastDay", "your last day"), reason: text(f, "reason", 20), note: text(f, "note", 1000), password }));
}
export async function withdrawResignation(id: string): Promise<ActionResult> {
  const { viewer } = await requireEmployee();
  return said("Withdrawn.", () => withdraw(viewer, String(id)));
}
export async function sendView(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer } = await requireEmployee();
  const r = await said("", async () => giveView(viewer, text(f, "id", 64), text(f, "view", 20), text(f, "note", 1000)));
  return r?.error ? r : redirect("/my/approvals?saved=1"); // the form is gone once it is sent, so the page says it
}
/** Also behind HR's ticks on the exit. */
export async function tickLeavingTask(taskId: string, done: boolean): Promise<ActionResult> {
  const v = await viewerWith(await requireRole(...CONSOLE_ROLES, "CANDIDATE", "EMPLOYEE"), "EXITS");
  return said("Saved.", () => tickExitTask(v, String(taskId), done === true));
}
