"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionResult } from "@/app/console/actions";
import { Refused, savePrivate, Stale } from "@/lib/people/changes";
import { contact, moreFrom, version } from "@/lib/people/form";
import { requireEmployee } from "@/lib/people/guard";
import { openDetails, staffPapers } from "@/lib/people/paper-list";
import { removePhoto } from "@/lib/people/photo";

/* Whose record it is comes from the session, never from the page. */

/** Logged like anyone else's opening of private details (FR-B14). */
export async function showMine(): ReturnType<typeof openDetails> {
  const { actor, id } = await requireEmployee();
  return openDetails(actor, id);
}

export async function removeMyPhoto(): Promise<ActionResult> {
  await removePhoto((await requireEmployee()).viewer);
  revalidatePath("/my");
  return { ok: true };
}

/** Only these contact details, and the further ones the company asks for, are the person's own to change (AC-B7). */
export async function saveMine(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { actor, id } = await requireEmployee();
  try {
    await savePrivate(actor, id, version(f), { ...contact(f), more: moreFrom(f, (await staffPapers()).more) });
  } catch (e) {
    if (e instanceof Stale) return { error: "Your record was changed while you were editing. Reload the page, open your private details again and make your change there." };
    if (e instanceof Refused) return { error: e.message };
    throw e;
  }
  revalidatePath("/my");
  redirect("/my?saved=1");
}
