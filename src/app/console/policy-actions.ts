"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Refused } from "@/lib/people/changes";
import { text } from "@/lib/people/form";
import { requireMover } from "@/lib/people/guard";
import { discardDraft, publish, retirePolicy, saveDetails } from "@/lib/policies/policies";
import type { ActionResult } from "./actions";

/* Company policies: only for whoever looks after everyone (BR-2). Drafts and paper copies carry files, so they go through /api/policy-files. */

async function then(work: () => Promise<string>): Promise<ActionResult> {
  let to = "";
  try {
    to = await work();
  } catch (e) {
    if (e instanceof Refused) return { error: e.message };
    throw e;
  } finally {
    for (const path of ["/console", "/my"]) revalidatePath(path, "layout");
  }
  return redirect(to);
}
const one = (id: string, more: string) => `/console/policies/${encodeURIComponent(id)}?${more}`;

export async function publishPolicy(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer } = await requireMover("LETTERS");
  return then(async () => one(text(f, "id", 64), `reached=${(await publish(viewer, text(f, "draftId", 64), text(f, "seen", 40))).reaches}`));
}
export async function savePolicyDetails(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer } = await requireMover("LETTERS");
  return then(async () => { const id = text(f, "id", 64); await saveDetails(viewer, id, { name: text(f, "name", 200), groupId: text(f, "groupId", 64) || null }); return one(id, "saved=1"); });
}
export async function throwAwayDraft(id: string): Promise<ActionResult> {
  const { viewer } = await requireMover("LETTERS");
  return then(async () => { await discardDraft(viewer, String(id)); return "/console/policies?saved=1"; });
}
export async function setPolicyRetired(id: string, retired: boolean): Promise<ActionResult> {
  const { viewer } = await requireMover("LETTERS");
  return then(async () => { await retirePolicy(viewer, String(id), retired === true); return one(String(id), "saved=1"); });
}
