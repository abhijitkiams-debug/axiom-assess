"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { approve, extend, hireOutside, sendBack, submit, withdraw } from "@/lib/offers/offers";
import { retireTemplate, saveTemplate } from "@/lib/offers/templates";
import { Refused } from "@/lib/people/changes";
import { day, text } from "@/lib/people/form";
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
  return change(await requirePeople(), "Submitted. Someone else approves it now.", ({ viewer, actor }) => submit(viewer, actor, ...at(f)));
}
export async function approveOffer(_: ActionResult, f: FormData): Promise<ActionResult> {
  return change(await requirePeople(), "Approved. The candidate can see it now.", ({ viewer, actor }) => approve(viewer, actor, ...at(f)));
}
export async function sendOfferBack(_: ActionResult, f: FormData): Promise<ActionResult> {
  return change(await requirePeople(), "Sent back.", ({ viewer, actor }) => sendBack(viewer, actor, ...at(f), text(f, "reason", 500)));
}
export async function extendOffer(_: ActionResult, f: FormData): Promise<ActionResult> {
  return change(await requirePeople(), "Saved.", ({ viewer, actor }) => extend(viewer, actor, ...at(f), day(f, "answerBy", "the last day to answer")));
}
export async function withdrawOffer(_: ActionResult, f: FormData): Promise<ActionResult> {
  return change(await requirePeople(), "Withdrawn.", ({ viewer, actor }) => withdraw(viewer, actor, ...at(f), text(f, "reason", 500)));
}

/** Finds or adds the person, then goes on to their offer. */
export async function addOutside(_: ActionResult, f: FormData): Promise<ActionResult> {
  let to = "";
  const r = await change(await requirePeople(), "", async ({ actor }) => {
    const { id, existing } = await hireOutside(actor, { name: text(f, "name", 120), who: text(f, "who", 200), phone: text(f, "phone", 40) });
    to = `/console/offers/new?candidate=${id}${existing ? "&found=1" : ""}`;
  });
  return to ? redirect(to) : r;
}

export async function saveLetterTemplate(_: ActionResult, f: FormData): Promise<ActionResult> {
  const r = await change(await requireMover(), "", ({ actor }) => saveTemplate(actor, text(f, "id", 200) || null, { name: text(f, "name", 80), body: text(f, "body", 20_000).replace(/\r\n/g, "\n") }));
  return r?.error ? r : redirect("/console/offers/templates?saved=1");
}
export async function retireLetterTemplate(_: ActionResult, f: FormData): Promise<ActionResult> {
  return change(await requireMover(), "", ({ actor }) => retireTemplate(actor, text(f, "id", 200), f.get("retired") === "1"));
}
