"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/app/console/actions";
import { CONSOLE_ROLES } from "@/lib/access";
import { requireRole } from "@/lib/auth";
import { signatureFrom } from "@/lib/offers/form";
import { removeDocument, saveDetails, signAppointment, tickTask } from "@/lib/offers/joining";
import { viewerWith, type Viewer } from "@/lib/people/access";
import { Refused } from "@/lib/people/changes";
import { contact, optionalDay, text } from "@/lib/people/form";

/** For whoever is joining or has a task for a joiner, whatever they sign in with. src/lib/offers finds what is theirs by who they are. */
async function mine(message: string, work: (v: Viewer) => Promise<void>): Promise<ActionResult> {
  const v = await viewerWith(await requireRole(...CONSOLE_ROLES, "CANDIDATE", "EMPLOYEE"), "JOINING");
  try {
    await work(v);
  } catch (e) {
    if (e instanceof Refused) return { error: e.message };
    throw e;
  }
  for (const path of ["/me", "/my"]) revalidatePath(path, "layout");
  return { ok: true, message };
}

export async function saveMyDetails(_: ActionResult, f: FormData): Promise<ActionResult> {
  return mine("Saved. You can change this until you join.", async (v) => saveDetails(v, text(f, "id", 200), { ...contact(f), birthDate: optionalDay(f, "birthDate", "your date of birth") }));
}
export async function removeMyDocument(fileId: string): Promise<ActionResult> {
  return mine("Removed.", (v) => removeDocument(v, String(fileId)));
}
export async function signMyAppointment(_: ActionResult, f: FormData): Promise<ActionResult> {
  return mine("Signed.", async (v) => signAppointment(v, text(f, "id", 200), text(f, "letter", 200), signatureFrom(f)));
}
/** Also behind HR's ticks: tickTask lets them tick any task of an offer they may see. */
export async function tickJoiningTask(taskId: string, done: boolean): Promise<ActionResult> {
  const r = await mine("Saved.", (v) => tickTask(v, String(taskId), done === true));
  revalidatePath("/console/offers", "layout");
  return r;
}
