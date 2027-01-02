"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { cancelAssets, confirmAssets, matchAssets, startAssets, undoAssets } from "@/lib/desks/asset-import";
import { MAX_DETAILS, putMember, removeDesk, removeKind, removeMember, saveDesk, saveKind } from "@/lib/desks/desks";
import { removeHelpKind, saveHelpKind } from "@/lib/desks/help-setup";
import { managerFrom, type Viewer } from "@/lib/people/access";
import { Refused } from "@/lib/people/changes";
import { day, need, text } from "@/lib/people/form";
import { requireMover } from "@/lib/people/guard";
import { SheetError } from "@/lib/sheets";
import type { ActionResult } from "./actions";

/* Desks, their people and kinds of item, and items from a file: only for whoever looks after everyone (BR-2). */

const DESKS = "/console/desks?saved=1", IMPORT = "/console/assets/import";
async function then(work: (v: Viewer) => Promise<string>): Promise<ActionResult> {
  const { viewer } = await requireMover("ASSETS");
  let to = "";
  try {
    to = await work(viewer);
  } catch (e) {
    if (e instanceof Refused || e instanceof SheetError) return { error: e.message };
    throw e;
  } finally {
    for (const path of ["/console", "/my"]) revalidatePath(path, "layout");
  }
  return redirect(to);
}

export async function keepDesk(_: ActionResult, f: FormData): Promise<ActionResult> {
  return then(async (v) => { await saveDesk(v, text(f, "id", 64) || null, { name: text(f, "name", 200), locationId: text(f, "locationId", 64) || null, lettersWait: f.get("lettersWait") === "1" }); return DESKS; });
}
export async function dropDesk(id: string): Promise<ActionResult> { return then(async (v) => { await removeDesk(v, String(id)); return DESKS; }); }
export async function addMember(_: ActionResult, f: FormData): Promise<ActionResult> {
  return then(async (v) => { await putMember(v, text(f, "deskId", 64), await managerFrom(v, need(f, "person", 200, "Choose a person from the list."), "Choose a person from the list."), f.get("lead") === "1"); return DESKS; });
}
export async function makeLead(deskId: string, employeeId: string): Promise<ActionResult> { return then(async (v) => { await putMember(v, String(deskId), String(employeeId), true); return DESKS; }); }
export async function dropMember(deskId: string, employeeId: string): Promise<ActionResult> { return then(async (v) => { await removeMember(v, String(deskId), String(employeeId)); return DESKS; }); }
export async function keepKind(_: ActionResult, f: FormData): Promise<ActionResult> {
  return then(async (v) => {
    const details = Array.from({ length: MAX_DETAILS }, (_x, i) => ({ id: text(f, `detail id ${i}`, 64) || null, name: text(f, `detail name ${i}`, 200) }));
    await saveKind(v, text(f, "id", 64) || null, { deskId: text(f, "deskId", 64), name: text(f, "name", 200), details });
    return DESKS;
  });
}
export async function dropKind(id: string): Promise<ActionResult> { return then(async (v) => { await removeKind(v, String(id)); return DESKS; }); }

export async function keepHelpKind(_: ActionResult, f: FormData): Promise<ActionResult> {
  return then(async (v) => { await saveHelpKind(v, text(f, "id", 64) || null, { deskId: text(f, "deskId", 64), name: text(f, "name", 200), days: Number(text(f, "days", 5)), firstId: text(f, "firstId", 64) || null, private: f.get("private") === "1" }); return DESKS; });
}
export async function dropHelpKind(id: string): Promise<ActionResult> { return then(async (v) => { await removeHelpKind(v, String(id)); return DESKS; }); }

/* ------------------------------ Items from a file ------------------------------ */

const at = (id: string) => `${IMPORT}?${new URLSearchParams({ id })}`;
export async function uploadAssets(_: ActionResult, f: FormData): Promise<ActionResult> {
  return then(async (v) => {
    const file = f.get("file");
    if (!(file instanceof File) || !file.size) throw new Refused("Choose a file.");
    return at(await startAssets(v, file, file.name));
  });
}
export async function matchAssetColumns(_: ActionResult, f: FormData): Promise<ActionResult> {
  return then(async (v) => {
    const id = text(f, "id", 64);
    await matchAssets(v, id, { columns: Array.from({ length: 200 }, (_x, i) => text(f, `column ${i}`, 300)), kindId: text(f, "kindId", 64) || null, order: text(f, "order", 3) === "mdy" ? "mdy" : "dmy", on: day(f, "on", "the day") });
    return at(id);
  });
}
export async function bringInAssets(_: ActionResult, f: FormData): Promise<ActionResult> {
  return then(async (v) => { const id = text(f, "id", 64); await confirmAssets(v, id, text(f, "digest", 64)); return at(id); });
}
export async function cancelAssetImport(id: string): Promise<ActionResult> { return then(async (v) => { await cancelAssets(v, String(id)); return IMPORT; }); }
export async function undoAssetImport(id: string): Promise<ActionResult> { return then(async (v) => { await undoAssets(v, String(id)); return at(String(id)); }); }
