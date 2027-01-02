"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { checkMany, declineAsk, issueMany, releaseMany, type Left, type Many } from "@/lib/exit/requests";
import { Refused } from "@/lib/people/changes";
import { text } from "@/lib/people/form";
import { requirePeople } from "@/lib/people/guard";
import type { ActionResult } from "./actions";

/* Letters on request. src/lib/exit/requests.ts decides whose they are; what a page sends is taken apart here first. */

type Or<T> = { error: string } | T;
async function tell<T>(work: () => Promise<T>): Promise<Or<T>> {
  try { return await work(); } catch (e) { if (e instanceof Refused) return { error: e.message }; throw e; }
}
const strings = (x: unknown): string[] => (Array.isArray(x) ? x.filter((i): i is string => typeof i === "string") : []);
const many = (x: Many): Many => ({
  templateId: String(x?.templateId ?? ""), ids: strings(x?.ids), forWhom: String(x?.forWhom ?? ""),
  typed: Object.fromEntries(Object.entries(x?.typed ?? {}).filter((e): e is [string, string] => typeof e[1] === "string")),
});

export async function turnDownAsk(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer } = await requirePeople("LETTERS");
  const r = await tell(async () => { await declineAsk(viewer, text(f, "id", 64), text(f, "reason", 1000)); return { ok: true }; });
  revalidatePath("/console", "layout");
  return "error" in r ? r : redirect("/console/letters?saved=1");
}
export async function checkLetters(x: Many): Promise<Or<Awaited<ReturnType<typeof checkMany>>>> {
  const { viewer } = await requirePeople("LETTERS");
  return tell(() => checkMany(viewer, many(x)));
}
export async function makeLetters(x: Many): Promise<Or<{ made: string[]; left: Left[] }>> {
  const { viewer } = await requirePeople("LETTERS");
  return tell(() => issueMany(viewer, many(x)));
}
export async function releaseSeveral(ids: string[]): Promise<Or<{ released: number; left: Left[] }>> {
  const { viewer } = await requirePeople("LETTERS");
  return tell(() => releaseMany(viewer, strings(ids)));
}
