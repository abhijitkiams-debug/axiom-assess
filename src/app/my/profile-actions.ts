"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/app/console/actions";
import { CONSOLE_ROLES } from "@/lib/access";
import { requireRole } from "@/lib/auth";
import type { Errors } from "@/lib/candidates/form";
import { fillFromCandidate, saveAbout } from "@/lib/people/about";
import { Refused, Stale } from "@/lib/people/changes";
import { text } from "@/lib/people/form";
import { agree, agreedOnPaper, answerStaffPaper, openStaffNumbers, saveStaffNumbers, takeBack, takeOffPaper } from "@/lib/people/papers";
import type { SessionUser } from "@/lib/session";

/* About and papers of an employee, for them and for HR: the same buttons, whoever presses them. src/lib/people/about and papers ask whose it is and who may, at every step. */

type Said = { ok?: boolean; error?: string; message?: string; errors?: Errors };
const who = () => requireRole(...CONSOLE_ROLES, "CANDIDATE", "EMPLOYEE");
async function stay(work: (u: SessionUser) => Promise<Said | void>): Promise<Said> {
  const u = await who();
  let r: Said;
  try {
    r = (await work(u)) ?? { ok: true };
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    if (e instanceof Stale) return { error: e.message }; // drawing the page again would take away what they wrote, which they are told to copy
    r ={ error: e.message };
  }
  for (const path of ["/my", "/console/employees"]) revalidatePath(path, "layout"); // after a no as well: HR sees then that a PAN was tried
  return r;
}

/** `words`: what they read, so nobody agrees to words that changed meanwhile. */
export async function agreeToStaffPapers(id: string, words: string): Promise<ActionResult> { return stay((u) => agree(u, String(id), String(words))); }
export async function agreedToThemOnPaper(id: string): Promise<ActionResult> { return stay((u) => agreedOnPaper(u, String(id))); }

export async function acceptStaffPaper(id: string): Promise<ActionResult> { return stay((u) => answerStaffPaper(u, String(id), { yes: true })); }
export async function askStaffPaperAgain(_: ActionResult, f: FormData): Promise<ActionResult> {
  return stay(async (u) => { await answerStaffPaper(u, text(f, "id", 64), { yes: false, why: text(f, "why", 500) }); return { ok: true, message: "Asked for again." }; });
}
/** The first eight digits or the QR code can be read. */
export async function staffPaperNotCovered(id: string): Promise<ActionResult> {
  return stay((u) => answerStaffPaper(u, String(id), { yes: false, why: "The first eight digits or the QR code could be read, so we deleted the picture. Please cover them and send it again." }));
}
export async function takeOffStaffPaper(_: ActionResult, f: FormData): Promise<ActionResult> {
  return stay(async (u) => { await takeOffPaper(u, text(f, "id", 64), text(f, "why", 500)); return { ok: true, message: "Taken off." }; });
}
export async function takeBackPapers(_: ActionResult, f: FormData): Promise<ActionResult> {
  return stay(async (u) => { await takeBack(u, text(f, "id", 64), text(f, "why", 500)); return { ok: true, message: "Deleted." }; });
}
export async function keepStaffNumbers(_: ActionResult, f: FormData): Promise<ActionResult> {
  return stay(async (u) => { await saveStaffNumbers(u, text(f, "id", 64), { pan: text(f, "pan", 20), last4: text(f, "last4", 20) }); return { ok: true, message: "Saved." }; });
}
export async function showStaffNumbers(id: string): Promise<ActionResult> {
  const n = await openStaffNumbers(await who(), String(id)); // without drawing the page again, which would hide them
  return n ? { ok: true, data: n } : { error: "There is nothing here for you to open. Reload the page." };
}

/** `typed` is checked in saveAbout. */
export async function keepAbout(id: string, version: number, typed: unknown): Promise<Said> {
  return stay(async (u) => { const errors = await saveAbout(u, String(id), Number(version), typed); if (errors) return { errors }; });
}
export async function fillAboutFromHiring(id: string): Promise<ActionResult> { return stay((u) => fillFromCandidate(u, String(id))); }
