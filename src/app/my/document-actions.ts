"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionResult } from "@/app/console/actions";
import { askLetter, cancelAsk } from "@/lib/exit/requests";
import { Refused } from "@/lib/people/changes";
import { text } from "@/lib/people/form";
import { requireEmployee } from "@/lib/people/guard";
import { accept } from "@/lib/policies/policies";

/* Accepting a policy and asking for a letter: always for whoever is signed in. */

const HERE = "/my/documents";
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

export async function acceptPolicy(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer } = await requireEmployee();
  const password = String(f.get("password") ?? "").slice(0, 200); // as typed, spaces and all
  const r = await said("", async () => accept(viewer, text(f, "versionId", 64), password));
  return r?.error ? r : redirect(`${HERE}?accepted=1`);
}
export async function askForLetter(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer } = await requireEmployee();
  const r = await said("", async () => askLetter(viewer, text(f, "templateId", 64), text(f, "forWhom", 500)));
  return r?.error ? r : redirect(`${HERE}?asked=1`);
}
export async function takeBackAsk(id: string): Promise<ActionResult> {
  const { viewer } = await requireEmployee();
  return said("Taken back.", () => cancelAsk(viewer, String(id)));
}
