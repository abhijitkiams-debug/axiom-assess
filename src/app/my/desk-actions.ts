"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionResult } from "@/app/console/actions";
import { addItem, editItem, itemFor, record } from "@/lib/desks/assets";
import { STEPS, type Step } from "@/lib/desks/line";
import { managerFrom } from "@/lib/people/access";
import { Refused } from "@/lib/people/changes";
import { day, need, text } from "@/lib/people/form";
import { requireDesk, requireEmployee } from "@/lib/people/guard";

/* Items: what their holder says about them, and what a desk does with them. src/lib/desks decides who may. */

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
  return to ? redirect(to) : { ok: true, message: "Saved." };
}
const seq = (n: unknown) => (Number.isInteger(Number(n)) ? Number(n) : 0);
/** The item's page, where the person came from. */
const page = (f: FormData, id: string) => `${text(f, "from", 10) === "console" ? "/console/assets" : "/my/desk/items"}/${encodeURIComponent(id)}?saved=1`;
const details = (f: FormData) => Object.fromEntries([...f.entries()].flatMap(([k, s]) => (k.startsWith("detail ") && typeof s === "string" ? [[k.slice(7), s]] : [])));

/** Whoever got an item says that they have it, or that they don't. */
export async function answerItem(id: string, at: number, has: boolean): Promise<ActionResult> {
  const { viewer } = await requireEmployee();
  return then(async () => { await record(viewer, String(id), seq(at), has === true ? "CONFIRMED" : "NOT_RECEIVED", { on: viewer.today }); return ""; });
}
export async function reportItem(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer } = await requireEmployee();
  return then(async () => {
    const what = text(f, "what", 10);
    if (what !== "DAMAGED" && what !== "LOST") throw new Refused("Say whether it is damaged or lost.");
    await record(viewer, text(f, "id", 64), seq(text(f, "seq", 9)), what, { on: viewer.today, note: text(f, "note", 500) });
    return "/my?saved=1";
  });
}
export async function moveItem(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer } = await requireDesk();
  return then(async () => {
    const id = text(f, "id", 64), step = text(f, "step", 20);
    if (!Object.hasOwn(STEPS, step)) throw new Refused("That can’t be done with this item now. Reload the page.");
    // Before the name is looked up, or the answer tells anyone whose number exists.
    if (step === "GIVEN" && !(await itemFor(viewer, id))) throw new Refused("That item was not found. Reload the page.");
    const holderId = step === "GIVEN" ? await managerFrom(viewer, need(f, "person", 200, "Choose who gets it."), "Choose who gets it from the list.") : undefined;
    await record(viewer, id, seq(text(f, "seq", 9)), step as Step, { on: day(f, "on", "the day"), holderId, condition: text(f, "condition", 20), note: text(f, "note", 500) });
    return page(f, id);
  });
}
export async function keepItem(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer } = await requireDesk();
  return then(async () => {
    const id = text(f, "id", 64), x = { tag: text(f, "tag", 80), details: details(f), locationId: text(f, "locationId", 64) || null };
    if (id) { await editItem(viewer, id, x); return page(f, id); }
    return page(f, await addItem(viewer, { ...x, kindId: need(f, "kindId", 64, "Choose what kind of item it is."), on: day(f, "on", "the day") }));
  });
}
