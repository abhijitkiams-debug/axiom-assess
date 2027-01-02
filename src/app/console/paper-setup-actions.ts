"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { companyToday } from "@/lib/people/access";
import { Refused, type Actor } from "@/lib/people/changes";
import { text } from "@/lib/people/form";
import { MORE_KEYS } from "@/lib/people/more-details";
import { saveMoreDetails, savePaperAsk, savePaperWords, switchPapers } from "@/lib/people/paper-list";
import type { ActionResult } from "./actions";

/* Which papers and private details the company asks its employees for. Company Admin alone. */

async function stay(message: string, work: (actor: Actor) => Promise<void>): Promise<ActionResult> {
  const u = await requireRole("SUPER_ADMIN");
  try {
    await work({ id: u.id, today: await companyToday() });
  } catch (e) {
    if (e instanceof Refused) return { error: e.message };
    throw e;
  }
  for (const path of ["/my", "/console/employees"]) revalidatePath(path, "layout");
  return { ok: true, message };
}

export async function switchStaffPapers(_: ActionResult, f: FormData): Promise<ActionResult> {
  const on = f.get("on") === "yes";
  return stay(on ? "Papers are on." : "Papers are off.", (a) => switchPapers(a, on));
}
export async function saveStaffPaperWords(_: ActionResult, f: FormData): Promise<ActionResult> {
  return stay("Saved. Whoever agreed before keeps the words they agreed to.", (a) => savePaperWords(a, { text: text(f, "words", 5000), months: Number(text(f, "months", 9)) || 0 }));
}
export async function saveStaffPaperAsk(_: ActionResult, f: FormData): Promise<ActionResult> {
  return stay("Saved.", (a) => savePaperAsk(a, text(f, "id", 64) || null, { name: text(f, "name", 200), why: text(f, "why", 500), need: text(f, "need", 20), group: text(f, "group", 20) }));
}
export async function saveFurtherDetails(_: ActionResult, f: FormData): Promise<ActionResult> {
  return stay("Saved.", (a) => saveMoreDetails(a, MORE_KEYS.filter((k) => f.get(k) === "on")));
}
