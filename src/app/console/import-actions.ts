"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { findPeople, type Viewer } from "@/lib/people/access";
import { Refused } from "@/lib/people/changes";
import { ALWAYS, type Field } from "@/lib/people/fields";
import { requireMover } from "@/lib/people/guard";
import { cancelImport, confirmImport, markChecked, matchImport, saveWords, startImport, undoImport } from "@/lib/people/import";
import { Unclear, type Target } from "@/lib/people/import-read";
import type { Words } from "@/lib/people/import-plan";
import { SheetError } from "@/lib/sheets";
import type { ActionResult } from "./actions";

/* Moving in, one action per step. Each asks who it is first, then makes one call into src/lib/people/import.ts. */

const PAGE = "/console/employees/import";
const text = (f: FormData, k: string, max = 200) => { const v = f.get(k); return typeof v === "string" ? v.trim().slice(0, max) : ""; };

async function answer(v: Viewer, work: () => Promise<ActionResult>): Promise<ActionResult> {
  try {
    return await work();
  } catch (e) {
    if (e instanceof Unclear || e instanceof SheetError) return { error: e.message };
    if (!(e instanceof Refused)) throw e;
    if (!e.people.length) return { error: e.message };
    const names = (await findPeople(v, e.people.slice(0, 10))).map((p) => p.name);
    return { error: `${e.message} ${names.join(", ")}${e.people.length > 10 ? ` and ${e.people.length - 10} more` : ""}.` };
  }
}
const next = (id?: string): never => {
  revalidatePath("/console/employees", "layout");
  redirect(id ? `${PAGE}?id=${encodeURIComponent(id)}` : PAGE);
};

export async function uploadPeople(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer, actor } = await requireMover("EMPLOYEES");
  return answer(viewer, async () => {
    const file = f.get("file");
    if (!(file instanceof File) || !file.size) throw new Refused("Choose a file.");
    return next(await startImport(actor, file, file.name, text(f, "kind") === "HISTORY" ? "HISTORY" : "PEOPLE"));
  });
}

export async function matchPeople(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer, actor } = await requireMover("EMPLOYEES");
  return answer(viewer, async () => {
    const id = text(f, "id");
    const order = text(f, "order");
    const same = Object.fromEntries(ALWAYS.flatMap((k: Field) => (text(f, `same ${k}`) ? [[k, text(f, `same ${k}`)]] : [])));
    // matchImport keeps only targets it knows.
    const columns = Array.from({ length: 200 }, (_, i) => (text(f, `column ${i}`) || null) as Target | null);
    await matchImport(actor, id, { sheet: Number(text(f, "sheet")), row: Number(text(f, "row")), columns, order: order === "dmy" || order === "mdy" ? order : null, same });
    return next(id);
  });
}

export async function matchWords(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer, actor } = await requireMover("EMPLOYEES");
  return answer(viewer, async () => {
    const id = text(f, "id");
    const words: Record<string, Record<string, string>> = {};
    for (const [k, v] of f) {
      const [, field, word] = /^word (\w+) ([\s\S]+)$/.exec(k) ?? [];
      if (field && typeof v === "string") words[field] = { ...words[field], [word]: v.slice(0, 64) };
    }
    await saveWords(actor, id, words as Words); // which keeps only words that are in the file
    return next(id);
  });
}

export async function confirmPeople(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer, actor } = await requireMover("EMPLOYEES");
  return answer(viewer, async () => {
    const id = text(f, "id");
    try {
      await confirmImport(viewer, actor, id, { digest: text(f, "digest"), take: f.getAll("take").filter((x): x is string => typeof x === "string") });
    } catch (e) {
      if (e instanceof Refused) revalidatePath(PAGE); // so "look again" has something new to look at
      throw e;
    }
    return next(id);
  });
}

export async function cancelPeople(id: string): Promise<ActionResult> {
  const { viewer, actor } = await requireMover("EMPLOYEES");
  return answer(viewer, async () => { await cancelImport(actor, String(id)); return next(); });
}
export async function undoPeople(id: string): Promise<ActionResult> {
  const { viewer, actor } = await requireMover("EMPLOYEES");
  return answer(viewer, async () => { await undoImport(viewer, actor, String(id)); return next(String(id)); });
}
export async function checkPeople(id: string): Promise<ActionResult> {
  const { viewer, actor } = await requireMover("EMPLOYEES");
  return answer(viewer, async () => { await markChecked(actor, String(id)); return next(String(id)); });
}
