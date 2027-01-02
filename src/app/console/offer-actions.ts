"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { didNotJoin, joined, leaver, moveDate, removeTask, review, saveTask, setCheck, setHold } from "@/lib/offers/joining";
import { approve, extend, hireOutside, sendBack, submit, withdraw } from "@/lib/offers/offers";
import { readPay, savePay } from "@/lib/field/pay";
import { taskInput } from "@/lib/offers/form";
import { removeAsk, saveDocumentAsk, saveTaskAsk } from "@/lib/offers/setup";
import { retireTemplate, saveTemplate } from "@/lib/offers/templates";
import { bossFrom, type Viewer } from "@/lib/people/access";
import { Refused, type Values } from "@/lib/people/changes";
import { FIELDS, type EmploymentType } from "@/lib/people/fields";
import { day, email, need, text } from "@/lib/people/form";
import { requireMover, requirePeople } from "@/lib/people/guard";
import type { ActionResult } from "./actions";

/* Offers without a file (uploads go through /api/offers). Who is asking, then one call into src/lib/offers, which checks the offer is theirs. */

type Who = Awaited<ReturnType<typeof requirePeople>>;
async function change(who: Who, message: string, work: (who: Who) => Promise<unknown>): Promise<ActionResult> {
  try {
    await work(who);
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    return { error: e.message }; // the page stays as it is, or the message and what they typed would go with it
  }
  revalidatePath("/console", "layout"); // the menu counts what is waiting
  return { ok: true, message };
}
const at = (f: FormData) => [text(f, "id", 200), Number(text(f, "revision", 9))] as const;

export async function submitOffer(_: ActionResult, f: FormData): Promise<ActionResult> {
  return change(await requirePeople("OFFERS"), "Submitted.Someone else approves it now.", ({ viewer, actor }) => submit(viewer, actor, ...at(f)));
}
export async function approveOffer(_: ActionResult, f: FormData): Promise<ActionResult> {
  return change(await requirePeople(), "Approved. The candidate can see it now.", ({ viewer, actor }) => approve(viewer, actor, ...at(f)));
}
export async function sendOfferBack(_: ActionResult, f: FormData): Promise<ActionResult> {
  return change(await requirePeople(), "Sent back.", ({ viewer, actor }) => sendBack(viewer, actor, ...at(f), text(f, "reason", 500)));
}
export async function extendOffer(_: ActionResult, f: FormData): Promise<ActionResult> {
  return change(await requirePeople("OFFERS"), "Saved.", ({ viewer, actor }) => extend(viewer, actor, ...at(f), day(f, "answerBy", "the last day to answer")));
}
export async function withdrawOffer(_: ActionResult, f: FormData): Promise<ActionResult> {
  return change(await requirePeople("OFFERS"), "Withdrawn.", ({ viewer, actor }) => withdraw(viewer, actor, ...at(f), text(f, "reason", 500)));
}

/* The salary of an offer in a mandate. */

export async function savePayment(_: ActionResult, f: FormData): Promise<ActionResult> {
  const number = (k: string) => (text(f, k, 12) === "" ? null : Number(text(f, k, 12)));
  return onOffer(f, (v, ...o) => savePay(v, ...o, { base: number("base") ?? NaN, variable: number("variable") ?? NaN, pf: number("pf"), tds: number("tds"), fee: number("fee") }), ["OFFERS", "MANAGE", "SALARY"]);
}
export async function showPay(offerId: string, versionId: string): Promise<ActionResult> {
  const { viewer } = await requirePeople("OFFERS", "SEE", "SALARY");
  const pay = await readPay(viewer, String(offerId), String(versionId));
  return pay ? { ok: true, data: pay } : { error: "There is no salary here for you to see. Reload the page." }; // without drawing the page again, which would hide it
}

/* Joining. A panel that saved closes: back to the offer, which shows the result. */

async function onOffer(f: FormData, work: (v: Viewer, id: string, revision: number) => Promise<unknown>, needs: Parameters<typeof requirePeople> = ["JOINING"]): Promise<ActionResult> {
  const r = await change(await requirePeople(...needs),"", ({ viewer }) => work(viewer, ...at(f)));
  return r?.error ? r : redirect(`/console/offers/${encodeURIComponent(text(f, "id", 200))}?saved=1`);
}
export async function moveJoining(_: ActionResult, f: FormData): Promise<ActionResult> {
  return onOffer(f, async (v, ...o) => moveDate(v, ...o, { joinOn: day(f, "joinOn", "the joining date"), reason: text(f, "reason", 500) }));
}
export async function saveCheck(_: ActionResult, f: FormData): Promise<ActionResult> {
  return onOffer(f, async (v, ...o) => setCheck(v, ...o, { check: text(f, "check", 40), note: text(f, "note", 1000) }));
}
export async function holdJoining(_: ActionResult, f: FormData): Promise<ActionResult> {
  return onOffer(f, async (v, ...o) => setHold(v, ...o, text(f, "reason", 500)));
}
export async function liftHold(id: string, revision: number): Promise<ActionResult> {
  return change(await requirePeople("JOINING"), "Saved.", ({ viewer }) => setHold(viewer, String(id), Number(revision), null));
}
export async function acceptDocument(id: string, revision: number, fileId: string): Promise<ActionResult> {
  return change(await requirePeople("JOINING", "MANAGE", "PAPERS"), "Saved.", ({ viewer }) => review(viewer, String(id), Number(revision), String(fileId), null));
}
export async function askAgain(_: ActionResult, f: FormData): Promise<ActionResult> {
  return onOffer(f, async (v, ...o) => review(v, ...o, text(f, "file", 200), text(f, "reason", 500)), ["JOINING", "MANAGE", "PAPERS"]);
}
export async function recordNoShow(_: ActionResult, f: FormData): Promise<ActionResult> {
  return onOffer(f, async (v, ...o) => didNotJoin(v, ...o, text(f, "reason", 500)));
}

export async function saveJoiningTask(_: ActionResult, f: FormData): Promise<ActionResult> {
  return onOffer(f, async (v, ...o) => saveTask(v, ...o, text(f, "task", 200) || null, await taskInput(v, f)));
}
export async function removeJoiningTask(id: string, revision: number, taskId: string): Promise<ActionResult> {
  return change(await requirePeople("JOINING"), "Removed.", ({ viewer }) => removeTask(viewer, String(id), Number(revision), String(taskId)));
}

/** They came. On to their new record, where a sign-in is the next step (FR-B14). */
export async function recordJoined(_: ActionResult, f: FormData): Promise<ActionResult> {
  let to = "";
  const r = await change(await requirePeople("JOINING"), "", async ({ viewer }) => {
    const values: Values = {};
    for (const field of FIELDS) {
      const s = text(f, field, 200);
      if (s) values[field] = s.toLowerCase() === "none" ? null : field === "MANAGER" ? await bossFrom(viewer, s) : s;
    }
    const before = text(f, "rehire", 200);
    to = await joined(viewer, ...at(f), { number: text(f, "number", 32), workEmail: email(f, "workEmail"), rehireId: before === "other" ? await leaver(need(f, "oldNumber", 32, "Enter their old employee number.")) : before || null, values });
  });
  return to ? redirect(`/console/employees/${to}?joined=1`) : r;
}

export async function saveJoiningDocument(_: ActionResult, f: FormData): Promise<ActionResult> {
  const types = f.getAll("types").map(String) as EmploymentType[];
  const r = await change(await requireMover("JOINING"), "", async ({ actor }) => saveDocumentAsk(actor, text(f, "id", 200) || null, { name: text(f, "name", 100), why: text(f, "why", 200), required: f.get("required") === "1", types }));
  return r?.error ? r : redirect("/console/joining/setup?saved=1");
}
export async function saveSetupTask(_: ActionResult, f: FormData): Promise<ActionResult> {
  const r = await change(await requireMover("JOINING"), "", async ({ viewer, actor }) => saveTaskAsk(actor, text(f, "id", 200) || null, await taskInput(viewer, f)));
  return r?.error ? r : redirect("/console/joining/setup?saved=1");
}
export async function removeFromSetup(list: "documents" | "tasks", id: string): Promise<ActionResult> {
  return change(await requireMover("JOINING"), "Removed.", ({ actor }) => removeAsk(actor, list === "tasks" ? "tasks" : "documents", String(id)));
}

/** Finds or adds the person, then goes on to their offer. */
export async function addOutside(_: ActionResult, f: FormData): Promise<ActionResult> {
  let to = "";
  const r = await change(await requirePeople("OFFERS", "MANAGE", "SALARY"), "", async ({ actor }) => {
    const { id, existing } = await hireOutside(actor, { name: text(f, "name", 120), who: text(f, "who", 200), phone: text(f, "phone", 40) });
    to = `/console/offers/new?candidate=${id}${existing ? "&found=1" : ""}`;
  });
  return to ? redirect(to) : r;
}

export async function saveLetterTemplate(_: ActionResult, f: FormData): Promise<ActionResult> {
  const r = await change(await requireMover("LETTERS"), "", ({ actor }) => saveTemplate(actor, text(f, "id", 200) || null, { name: text(f, "name", 80), body: text(f, "body", 20_000).replace(/\r\n/g, "\n"), purpose: text(f, "purpose", 20) || undefined, askable: f.get("askable") === "1" }));
  return r?.error ? r : redirect("/console/offers/templates?saved=1");
}
export async function retireLetterTemplate(_: ActionResult, f: FormData): Promise<ActionResult> {
  return change(await requireMover("LETTERS"), "", ({ actor }) => retireTemplate(actor, text(f, "id", 200), f.get("retired") === "1"));
}
