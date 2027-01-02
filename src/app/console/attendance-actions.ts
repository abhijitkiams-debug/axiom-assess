"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { RuleWay } from "@/lib/attendance/day";
import { cancelFile, confirmFile, matchFile, startFile } from "@/lib/attendance/device";
import { settleDays } from "@/lib/attendance/fixes";
import { placeFrom, settledAs, time } from "@/lib/attendance/form";
import { endAttendance, removeAttendance, removeShift, removeSite, saveAttendance, saveShift, saveSite } from "@/lib/attendance/setup";
import { closeMonth } from "@/lib/attendance/sheet";
import { Refused } from "@/lib/people/changes";
import { day, need, optionalDay, text } from "@/lib/people/form";
import { requireMover, requirePeople } from "@/lib/people/guard";
import { SheetError } from "@/lib/sheets";
import { move } from "@/lib/time/setup";
import type { ActionResult } from "./actions";

/* Attendance for HR: settling days and closing months, for the people they look after (src/lib/attendance checks); rules and device files, for those who see everyone. */

const SETUP = "/console/attendance/setup", FILES = "/console/attendance/files";
type Seen = Awaited<ReturnType<typeof requirePeople>>;

async function answer(who: Seen, work: (w: Seen) => Promise<string | void>): Promise<ActionResult> {
  try {
    return { ok: true, message: (await work(who)) ?? "Saved." };
  } catch (e) {
    if (e instanceof Refused || e instanceof SheetError) return { error: e.message };
    throw e;
  } finally {
    for (const path of ["/my", "/console"]) revalidatePath(path, "layout");
  }
}
/** For those who see everyone. `to` is where it goes when saved. */
async function forAll(work: (w: Seen) => Promise<void>, to?: () => string): Promise<ActionResult> {
  const r = await answer(await requireMover("TIME"), work);
  if (to && r?.ok) redirect(to());
  return r;
}
const idOf = (f: FormData) => text(f, "id", 64) || null;
const minutes = (f: FormData, k: string, what: string) => { const s = text(f, k, 6); if (!/^\d{0,5}$/.test(s)) throw new Refused(`Enter ${what} as a whole number.`); return Number(s); };

/* ------------------------------ Days and months ------------------------------ */

export async function settle(_: ActionResult, f: FormData): Promise<ActionResult> {
  // It answers a correction that waits for the day, which a company-made role never does (ADR-016, D2).
  return answer(await requirePeople(), async ({ viewer }) => {
    const rows = f.getAll("row").map((r) => { const [employeeId, on] = String(r).split(" "); return { employeeId, day: on ?? "" }; });
    const n = await settleDays(viewer, rows, settledAs(f), text(f, "reason", 500));
    return `${n} ${n === 1 ? "day" : "days"} settled.`;
  });
}
export async function closeAttendance(entityId: string, month: string): Promise<ActionResult> {
  return answer(await requirePeople("TIME"), ({ viewer }) => closeMonth(viewer, String(entityId), String(month)));
}

/* ------------------------------ Setup ------------------------------ */

export async function saveAttendanceRule(_: ActionResult, f: FormData): Promise<ActionResult> {
  return forAll(async ({ actor }) => { await saveAttendance(actor, idOf(f), { groupId: text(f, "groupId", 64), way: text(f, "way", 5) as RuleWay, shiftId: text(f, "shiftId", 64) || null, startsOn: day(f, "startsOn", "the first day"), endsOn: optionalDay(f, "endsOn", "the last day") }); }, () => `${SETUP}?saved=1`);
}
export async function endAttendanceRule(_: ActionResult, f: FormData): Promise<ActionResult> {
  return forAll(({ actor }) => endAttendance(actor, idOf(f) ?? "", optionalDay(f, "endsOn", "the last day")), () => `${SETUP}?saved=1`);
}
export async function dropAttendanceRule(id: string): Promise<ActionResult> { return forAll(({ actor }) => removeAttendance(actor, String(id))); }
export async function moveAttendanceRule(id: string, by: number): Promise<ActionResult> { return forAll(async ({ actor }) => { await move(actor, "attendance", String(id), by < 0 ? -1 : 1); }); }
export async function saveWorkShift(_: ActionResult, f: FormData): Promise<ActionResult> {
  return forAll(async ({ actor }) => {
    await saveShift(actor, idOf(f), { name: need(f, "name", 80, "Enter a name."), startsAt: time(f, "startsAt", "the start"), endsAt: time(f, "endsAt", "the end"), breakMinutes: minutes(f, "breakMinutes", "the break"), grace: minutes(f, "grace", "the grace") });
  }, () => `${SETUP}?tab=shifts&saved=1`);
}
export async function dropShift(id: string): Promise<ActionResult> { return forAll(({ actor }) => removeShift(actor, String(id))); }
export async function saveWorkSite(_: ActionResult, f: FormData): Promise<ActionResult> {
  return forAll(async ({ actor }) => { await saveSite(actor, idOf(f), { name: need(f, "name", 80, "Enter a name."), ...placeFrom(f), metres: minutes(f, "metres", "the distance") }); }, () => `${SETUP}?tab=sites&saved=1`);
}
export async function dropSite(id: string): Promise<ActionResult> { return forAll(({ actor }) => removeSite(actor, String(id))); }

/* ------------------------------ Files from a device ------------------------------ */

const filePage = (id: string) => `${FILES}?${new URLSearchParams({ id })}`;
export async function uploadMarks(_: ActionResult, f: FormData): Promise<ActionResult> {
  let id = "";
  return forAll(async ({ actor }) => {
    const file = f.get("file");
    if (!(file instanceof File) || !file.size) throw new Refused("Choose a file.");
    id = await startFile(actor, file, file.name);
  }, () => filePage(id));
}
export async function matchMarks(_: ActionResult, f: FormData): Promise<ActionResult> {
  const id = text(f, "id", 64);
  return forAll(({ actor }) => matchFile(actor, id, { columns: Array.from({ length: 200 }, (_x, i) => text(f, `column ${i}`, 10)), order: text(f, "order", 3) === "mdy" ? "mdy" : "dmy" }), () => filePage(id));
}
export async function confirmMarks(_: ActionResult, f: FormData): Promise<ActionResult> {
  const id = text(f, "id", 64);
  return forAll(({ viewer, actor }) => confirmFile(viewer, actor, id, text(f, "digest", 64)), () => filePage(id));
}
export async function cancelMarks(id: string): Promise<ActionResult> { return forAll(({ actor }) => cancelFile(actor, String(id)), () => FILES); }
