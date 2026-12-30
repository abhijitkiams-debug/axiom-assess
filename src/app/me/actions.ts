"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/app/console/actions";
import { requireRole } from "@/lib/auth";
import { answerKeep } from "@/lib/openings/closing";
import { text } from "@/lib/people/form";

/** Whoever is signed in answers for their own application; another's id is no different from none (hiring-plan FR-A6). */
export async function answerKept(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireRole("CANDIDATE");
  if (!(await answerKeep({ userId: u.id, id: text(f, "id", 64) }, f.get("answer") === "yes"))) return { error: "This has changed since. Reload the page." };
  revalidatePath("/me");
  return { ok: true, message: f.get("answer") === "yes" ? "Thank you. We’ll keep your details." : "Taken back." };
}
