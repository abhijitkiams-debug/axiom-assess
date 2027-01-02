"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Give } from "@/lib/leave/balance";
import { confirmYear, correct, give } from "@/lib/leave/entries";
import { askFrom, days, whole } from "@/lib/leave/form";
import { cancelOpening, confirmOpening, matchOpening, startOpening, undoOpening } from "@/lib/leave/opening";
import { ask, plan, recount, type Plan } from "@/lib/leave/requests";
import { findPeople } from "@/lib/people/access";
import { Refused } from "@/lib/people/changes";
import { day, need, optionalDay, text } from "@/lib/people/form";
import { requireMover, requirePeople } from "@/lib/people/guard";
import { SheetError } from "@/lib/sheets";
import {
  copyHolidays, copyPolicy, endPolicy, givePattern, move, removeHoliday, removePattern, removePolicy, saveHoliday, savePattern, savePolicy, saveRule, saveType, startingPolicy, switchPolicy,
} from "@/lib/time/setup";
import type { ActionResult } from "./actions";

/* Leave for HR: setting it up, for those who look after everyone; and one person's leave, for HR who may change them (src/lib/leave checks). */

const SETUP = "/console/leave/setup", OPENING = "/console/leave/opening";
type Seen = Awaited<ReturnType<typeof requirePeople>>;

async function answer(who: Seen, work: (w: Seen) => Promise<string>): Promise<ActionResult> {
  try {
    return { ok: true, message: await work(who) };
  } catch (e) {
    if (e instanceof SheetError) return { error: e.message };
    if (!(e instanceof Refused)) throw e;
    if (!e.people.length) return { error: e.message };
    return { error: `${e.message} ${(await findPeople(who.viewer, e.people.slice(0, 10))).map((p) => p.name).join(", ")}.` };
  } finally {
    revalidatePath("/console", "layout"); // also after a no: a year end saves some people at a time
  }
}
/** Something that decides which days are free or which policy is whose: leave ahead is counted again at once. `to` is where it goes when saved. */
async function setup(work: (w: Seen) => Promise<unknown>, to?: string | (() => string)): Promise<ActionResult> {
  const r = await answer(await requireMover("TIME"), async (w) => { await work(w); await recount(w.viewer.today); return "Saved."; });
  if (to && r?.ok) redirect(typeof to === "string" ? to : to());
  return r;
}
const idOf = (f: FormData) => text(f, "id", 64) || null;
const count = (f: FormData, k: string, what: string) => whole(f, k, what) ?? 0;

/* ------------------------------ Setup ------------------------------ */

export async function moveInOrder(list: "policy" | "pattern" | "type", id: string, by: number): Promise<ActionResult> {
  return setup(async ({ actor }) => {
    if (!["policy", "pattern", "type"].includes(list)) throw new Refused("That list was not found.");
    await move(actor, list, String(id), by < 0 ? -1 : 1);
  });
}

export async function saveWorkPattern(_: ActionResult, f: FormData): Promise<ActionResult> {
  return setup(({ actor }) => {
    const group = text(f, "groupId", 64), weeks = Math.min(6, Math.max(1, Number(text(f, "weeks", 1)) || 1));
    return savePattern(actor, idOf(f), {
      name: need(f, "name", 80, "Enter a name."), groupId: group === "all" ? null : group || null, forAll: group === "all",
      startsOn: day(f, "startsOn", "the Monday the first week starts"), days: Array.from({ length: weeks * 7 }, (_x, i) => Number(text(f, `day ${i}`, 1))),
    });
  }, `${SETUP}?tab=patterns&saved=1`);
}
export async function dropPattern(id: string): Promise<ActionResult> { return setup(({ actor }) => removePattern(actor, String(id))); }

export async function saveHolidayDay(_: ActionResult, f: FormData): Promise<ActionResult> {
  const place = text(f, "locationId", 64);
  return setup(({ actor }) => saveHoliday(actor, idOf(f), { locationId: place, day: day(f, "day", "the date"), name: need(f, "name", 80, "Enter a name."), optional: f.get("optional") === "1" }),
    `${SETUP}?${new URLSearchParams({ tab: "holidays", at: place, year: text(f, "day", 10).slice(0, 4), saved: "1" })}`);
}
export async function dropHoliday(id: string): Promise<ActionResult> { return setup(({ actor }) => removeHoliday(actor, String(id))); }
export async function copyHolidayYear(place: string, from: number, to: number): Promise<ActionResult> {
  return setup(async ({ actor }) => {
    if (![from, to].every((y) => Number.isInteger(y) && y >= 2000 && y <= 2100)) throw new Refused("Choose a year.");
    await copyHolidays(actor, String(place), from, to);
  });
}

export async function saveLeaveType(_: ActionResult, f: FormData): Promise<ActionResult> {
  return setup(({ actor }) => saveType(actor, idOf(f), { name: need(f, "name", 80, "Enter a name."), paid: f.get("paid") === "1", private: f.get("private") === "1" }), `${SETUP}?tab=types&saved=1`);
}

const policyPage = (id: string) => `${SETUP}?${new URLSearchParams({ policy: id, saved: "1" })}`;
export async function saveLeavePolicy(_: ActionResult, f: FormData): Promise<ActionResult> {
  let id = "";
  return setup(async ({ actor }) => {
    id = await savePolicy(actor, idOf(f), { name: need(f, "name", 80, "Enter a name."), groupId: text(f, "groupId", 64) || null, yearMonth: Number(text(f, "yearMonth", 2)), optionalHolidays: count(f, "optionalHolidays", "the optional holidays") });
  }, () => policyPage(id));
}
export async function addStartingPolicy(): Promise<ActionResult> {
  let id = "";
  return setup(async ({ actor }) => { id = await startingPolicy(actor); }, () => policyPage(id));
}
export async function copyLeavePolicy(from: string): Promise<ActionResult> {
  let id = "";
  return setup(async ({ actor }) => { id = await copyPolicy(actor, String(from)); }, () => policyPage(id));
}
export async function dropPolicy(id: string): Promise<ActionResult> { return setup(({ actor }) => removePolicy(actor, String(id)), SETUP); }
export async function switchLeavePolicy(_: ActionResult, f: FormData): Promise<ActionResult> {
  return setup(({ actor }) => switchPolicy(actor, idOf(f) ?? "", f.get("off") === "1" ? null : day(f, "startsOn", "the first day")));
}
export async function endLeavePolicy(_: ActionResult, f: FormData): Promise<ActionResult> {
  return setup(({ actor }) => endPolicy(actor, idOf(f) ?? "", optionalDay(f, "endsOn", "the last day")));
}
export async function saveLeaveRule(_: ActionResult, f: FormData): Promise<ActionResult> {
  const policy = text(f, "policyId", 64);
  return setup(({ actor }) => saveRule(actor, policy, text(f, "typeId", 64), optionalDay(f, "startsOn", "the day it counts from"), {
    offered: f.get("offered") === "1", give: text(f, "give", 10) as Give, days: days(f, "days", "the days a year") ?? 0,
    workedPer: whole(f, "workedPer", "the days worked"), workedAfter: whole(f, "workedAfter", "the days worked"),
    canAsk: f.get("canAsk") === "1", halfDays: f.get("halfDays") === "1", mostAtOnce: whole(f, "mostAtOnce", "the most in one go"), noticeDays: count(f, "noticeDays", "the notice"),
    documentAfter: whole(f, "documentAfter", "after how many days a document is needed"),
    carry: f.get("carryAll") === "1" ? null : days(f, "carry", "the days that carry over") ?? 0, rest: text(f, "rest", 10) as "LAPSE" | "ENCASH",
    lapseDays: whole(f, "lapseDays", "after how many days they lapse"), waitMonths: count(f, "waitMonths", "the months"), countsOff: f.get("countsOff") === "1", forWorking: f.get("forWorking") === "1",
  }), policyPage(policy));
}

/* ------------------------------ One person ------------------------------ */

const person = (f: FormData) => text(f, "employeeId", 64);
export async function planLeaveFor(f: FormData): Promise<Plan | { error: string }> {
  const { viewer } = await requirePeople(); // recording leave is approving it, which a company-made role never does (ADR-016, D2)
  try { return await plan(viewer, askFrom(f), person(f)); } catch (e) { if (e instanceof Refused) return { error: e.message }; throw e; }
}
export async function recordLeave(_: ActionResult, f: FormData): Promise<ActionResult> {
  return answer(await requirePeople(), async ({ viewer }) => { await ask(viewer, askFrom(f), person(f)); return "Recorded."; });
}
export async function changeBalance(_: ActionResult, f: FormData): Promise<ActionResult> {
  return answer(await requirePeople("TIME"), async ({ viewer }) => {
    const amount = days(f, "days", "the days") ?? 0, type = text(f, "typeId", 64), why = text(f, "reason", 500);
    if (f.get("what") === "give") await give(viewer, person(f), type, amount, why, optionalDay(f, "lapsesOn", "the last day to use them"));
    else await correct(viewer, person(f), type, amount, why);
    return "Saved.";
  });
}
export async function giveOwnPattern(_: ActionResult, f: FormData): Promise<ActionResult> {
  return answer(await requirePeople("TIME"), async ({ viewer }) => {
    await givePattern(viewer, person(f), text(f, "patternId", 64) || null, day(f, "startsOn", "the date it starts"));
    await recount(viewer.today, [person(f)]);
    return "Saved.";
  });
}
export async function confirmYearEnd(_: ActionResult, f: FormData): Promise<ActionResult> {
  return answer(await requirePeople("TIME"), async ({ viewer }) => {
    const own: Record<string, number> = {};
    for (const k of f.keys()) if (k.startsWith("carry ")) { const n = days(f, k, "the days to carry"); if (n !== null) own[k.slice(6)] = n; }
    const n = await confirmYear(viewer, f.getAll("id").map(String), own);
    return n ? `Confirmed for ${n} ${n === 1 ? "person" : "people"}.` : "There was nothing left to confirm.";
  });
}

/* ------------------------------ Opening balances ------------------------------ */

const openingPage = (id: string) => `${OPENING}?${new URLSearchParams({ id })}`;
/** Bringing balances in is for those who look after everyone, like the employee importer. */
async function opening(work: (w: Seen) => Promise<unknown>, to: () => string): Promise<ActionResult> {
  const r = await answer(await requireMover("TIME"), async (w) => { await work(w); return "Done."; });
  if (r?.ok) redirect(to());
  return r;
}
export async function uploadBalances(_: ActionResult, f: FormData): Promise<ActionResult> {
  let id = "";
  return opening(async ({ actor }) => {
    const file = f.get("file");
    if (!(file instanceof File) || !file.size) throw new Refused("Choose a file.");
    id = await startOpening(actor, file, file.name);
  }, () => openingPage(id));
}
export async function matchBalances(_: ActionResult, f: FormData): Promise<ActionResult> {
  const id = text(f, "id", 64);
  return opening(({ actor }) => matchOpening(actor, id, { columns: Array.from({ length: 200 }, (_x, i) => text(f, `column ${i}`, 64)), on: day(f, "on", "the date the balances are of") }), () => openingPage(id));
}
export async function confirmBalances(_: ActionResult, f: FormData): Promise<ActionResult> {
  const id = text(f, "id", 64);
  return opening(({ viewer, actor }) => confirmOpening(viewer, actor, id, text(f, "digest", 64)), () => openingPage(id));
}
export async function cancelBalances(id: string): Promise<ActionResult> { return opening(({ actor }) => cancelOpening(actor, String(id)), () => OPENING); }
export async function undoBalances(id: string): Promise<ActionResult> { return opening(({ viewer, actor }) => undoOpening(viewer, actor, String(id)), () => openingPage(String(id))); }
