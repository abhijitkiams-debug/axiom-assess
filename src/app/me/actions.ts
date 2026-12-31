"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/app/console/actions";
import { requireRole } from "@/lib/auth";
import { choices, tell, type Choices } from "@/lib/interview-times/mine";
import { answerKeep } from "@/lib/openings/closing";
import { text } from "@/lib/people/form";
import { rateLimit } from "@/lib/ratelimit";

const tooMany = async (userId: string) => !(await rateLimit(`my-interview:${userId}`, 60, 60_000));
const TOO_MANY = { error: "Too many tries. Wait a minute, then try again." };

/** hiring-plan FR-B3: the signed-in candidate's own interview; another's is no different from none. */
export async function answerMyInterview(id: string, input: unknown): Promise<ActionResult> {
  const u = await requireRole("CANDIDATE");
  if (await tooMany(u.id)) return TOO_MANY;
  const done = await tell({ candidate: u.id }, id, input);
  revalidatePath("/me");
  return done;
}

export async function myOtherTimes(id: string): Promise<Choices> {
  const u = await requireRole("CANDIDATE");
  if (await tooMany(u.id)) return TOO_MANY;
  return choices({ candidate: u.id }, id);
}

/** Whoever is signed in answers for their own application; another's id is no different from none (hiring-plan FR-A6). */
export async function answerKept(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireRole("CANDIDATE");
  if (!(await answerKeep({ userId: u.id, id: text(f, "id", 64) }, f.get("answer") === "yes"))) return { error: "This has changed since. Reload the page." };
  revalidatePath("/me");
  return { ok: true, message: f.get("answer") === "yes" ? "Thank you. We’ll keep your details." : "Taken back." };
}
