"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionResult } from "@/app/console/actions";
import { handOn } from "@/lib/desks/questions";
import { Refused } from "@/lib/people/changes";
import { text } from "@/lib/people/form";
import { requireDesk, requireEmployee } from "@/lib/people/guard";
import { policiesAbout } from "@/lib/policies/policies";

/* Questions for a desk. What is said goes to /api/questions, for its files; src/lib/desks/questions decides who may. */

/** Hands a question on. Whoever does may not see it afterwards, so this goes back to the list. */
export async function handQuestion(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer } = await requireDesk();
  try {
    const to = text(f, "to", 70), id = to.slice(2);
    if (!/^[pk]:./.test(to)) throw new Refused("Choose where it goes.");
    await handOn(viewer, text(f, "id", 64), to[0] === "p" ? { employeeId: id } : { kindId: id }, text(f, "why", 600), Number(text(f, "seq", 9)) || 0);
  } catch (e) {
    if (e instanceof Refused) return { error: e.message };
    throw e;
  } finally {
    for (const path of ["/console", "/my"]) revalidatePath(path, "layout");
  }
  return redirect(`${f.get("from") === "console" ? "/console/desks" : "/my/desk"}/questions?saved=1`);
}

/** Policies that may answer it already, while someone writes what it is about. */
export async function policiesOn(subject: string): Promise<{ id: string; name: string }[]> {
  const { viewer } = await requireEmployee();
  return policiesAbout(viewer, String(subject).slice(0, 150));
}
