"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionResult } from "@/app/console/actions";
import { openPrivate, Refused, savePrivate, Stale, type Private } from "@/lib/people/changes";
import { contact, version } from "@/lib/people/form";
import { requireEmployee } from "@/lib/people/guard";
import { removePhoto } from "@/lib/people/photo";

/* Whose record it is comes from the session, never from the page. */

/** Logged like anyone else's opening of private details (FR-B14). */
export async function showMine(): Promise<{ details: Private | null }> {
  const { actor, id } = await requireEmployee();
  return { details: await openPrivate(actor, id) };
}

export async function removeMyPhoto(): Promise<void> {
  await removePhoto((await requireEmployee()).viewer);
  revalidatePath("/my");
}

/** Only these contact details are the person's own to change (AC-B7). */
export async function saveMine(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { actor, id } = await requireEmployee();
  try {
    await savePrivate(actor, id, version(f), contact(f));
  } catch (e) {
    if (e instanceof Stale) return { error: "Your record was changed while you were editing. Reload the page, open your private details again and make your change there." };
    if (e instanceof Refused) return { error: e.message };
    throw e;
  }
  revalidatePath("/my");
  redirect("/my?saved=1");
}
