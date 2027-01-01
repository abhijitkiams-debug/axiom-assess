"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/app/console/actions";
import { CONSOLE_ROLES } from "@/lib/access";
import { requireRole } from "@/lib/auth";
import { sayYes, takeBack } from "@/lib/field/papers";
import { Refused } from "@/lib/people/changes";
import type { SessionUser } from "@/lib/session";

/** For the person themself, whatever they sign in with. src/lib/field/papers finds out whose papers they are (field-hiring FR-B1). */
async function mine(work: (u: SessionUser) => Promise<void>): Promise<ActionResult> {
  const u = await requireRole(...CONSOLE_ROLES, "CANDIDATE", "EMPLOYEE");
  try {
    await work(u);
  } catch (e) {
    if (e instanceof Refused) return { error: e.message };
    throw e;
  }
  for (const path of ["/me", "/my"]) revalidatePath(path, "layout");
  return { ok: true };
}
/** `words`: what they read, so nobody agrees to words that changed meanwhile. */
export async function agreeToPapers(id: string, words: string): Promise<ActionResult> { return mine((u) => sayYes(u, String(id), String(words))); }
export async function takeBackPapers(id: string): Promise<ActionResult> { return mine((u) => takeBack(u, String(id))); }
