"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { HIRING_ROLES, MANDATE_ROLES } from "@/lib/access";
import { requireAccess, requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { requireRunner } from "@/lib/field/guard";
import { listed, MAY_REQUIRE } from "@/lib/field/details";
import { answerException, askException } from "@/lib/field/exceptions";
import { addNames, cancelMandates, confirmMandates, matchMandates, startMandates, undoMandates } from "@/lib/field/import";
import { retireFieldItem, saveFieldItem, setRequired, setStageDays, type ListKind, type MandateKind } from "@/lib/field/lists";
import { assignMandates, cancelMandate, changeMandate, createMandate, holdMandate, type MandateInput, type Priority } from "@/lib/field/mandates";
import { makePack, pickFrom } from "@/lib/field/packs";
import { savePaperAsk, savePaperWords, switchPapers } from "@/lib/field/paper-list";
import { answerPaper, openNumbers, saveNumbers } from "@/lib/field/papers";
import { decidePerson, lastSalary, savePerson } from "@/lib/field/people";
import { WAITS } from "@/lib/field/stage";
import { recordVisit, removeVisit, replace } from "@/lib/field/visits";
import { signInMessage } from "@/lib/openings/messages";
import { companyToday, viewerFor } from "@/lib/people/access";
import { Refused, type Actor } from "@/lib/people/changes";
import { day, optionalDay, text } from "@/lib/people/form";
import type { SessionUser } from "@/lib/session";
import { SheetError } from "@/lib/sheets";
import type { ActionResult } from "./actions";

const HERE = "/console/mandates";

/* Recruiters work on their own mandates, HR on all: src/lib/field asks whose they are at every step. What HR alone may do says so here. */
const worker = () => requireAccess("FIELD", "MANAGE", ...MANDATE_ROLES);
/** For papers: src/lib/field/papers asks for the Personal papers tick and whose they are. */
const reader = () => requireAccess("FIELD", "MANAGE", ...HIRING_ROLES);
const onlyHr = () => requireRole(...HIRING_ROLES);
const onlyAdmin = () => requireRole("SUPER_ADMIN");

async function stay(who: () => Promise<SessionUser>, work: (u: SessionUser, actor: Actor) => Promise<ActionResult>): Promise<ActionResult> {
  const u = await who();
  let done: ActionResult;
  try {
    done = await work(u, { id: u.id, today: await companyToday() });
  } catch (e) {
    if (!(e instanceof Refused || e instanceof SheetError)) throw e;
    return { error: e.message };
  }
  revalidatePath("/console", "layout"); // the dashboard and the menu too
  return done;
}
/** HR, or whoever manages all mandates. */
const run = (work: (actor: Actor) => Promise<ActionResult>) => stay(requireRunner, (_u, actor) => work(actor));
const hr = (work: (u: SessionUser) => Promise<ActionResult>) => stay(onlyHr, work);
async function then(work: (actor: Actor) => Promise<string>): Promise<ActionResult> {
  let to = "";
  const r = await run(async (actor) => { to = await work(actor); return undefined; });
  if (r?.error) return r;
  redirect(to);
}
const mandate = (id: string, more = "saved=1") => `${HERE}/${encodeURIComponent(id)}?${more}`;

/* ------------------------------ Mandates ------------------------------ */

export async function keepMandate(_: ActionResult, f: FormData): Promise<ActionResult> {
  return then(async (actor) => {
    const id = text(f, "id", 64), x: MandateInput = {
      kind: text(f, "kind", 20) as MandateKind, cityId: text(f, "cityId", 64), lenderId: text(f, "lenderId", 64), places: Number(text(f, "places", 9)), assigneeId: text(f, "assigneeId", 64) || null,
      openOn: day(f, "openOn", "the open date"), targetOn: day(f, "targetOn", "the target date"), priority: text(f, "priority", 20) as Priority, entityId: text(f, "entityId", 64), locationId: text(f, "locationId", 64),
      ...(f.has("asks verification") && { verification: f.get("verification") === "yes" }), // not on the form while papers are off
    };
    if (!id) return mandate(await createMandate(actor, x));
    await changeMandate(actor, id, x);
    return mandate(id, "tab=details&saved=1");
  });
}
export async function giveMandates(_: ActionResult, f: FormData): Promise<ActionResult> {
  return run(async (actor) => {
    const to = text(f, "to", 64);
    if (!to) throw new Refused("Choose who they go to.");
    const n = await assignMandates(actor, f.getAll("mandate").map(String), to === "none" ? null : to);
    return { ok: true, message: `${n} ${n === 1 ? "mandate" : "mandates"} given.` };
  });
}
export async function pauseMandate(id: string, on: boolean): Promise<ActionResult> {
  return run(async (actor) => { await holdMandate(actor, String(id), on === true); return { ok: true }; });
}
export async function endMandate(_: ActionResult, f: FormData): Promise<ActionResult> {
  return then(async (actor) => { const id = text(f, "id", 64); await cancelMandate(actor, id, text(f, "why", 2000), f.get("everyone") === "yes"); return mandate(id, "tab=details"); });
}

/* ------------------------------ People ------------------------------ */

/** What the form shows next: whose phone it is already, whose account the email opens, or how they sign in. */
export type PersonAnswer = { id?: string; known?: string[]; account?: { id: string; who: string }; moved?: { name: string; message: string } };
const months = (f: FormData, k: string) => { const s = text(f, k, 8); return s === "" ? null : Math.round(Number(s) * 12); };

export async function keepPerson(_: ActionResult, f: FormData): Promise<ActionResult> {
  let to = "";
  const r = await stay(worker, async (u, { today }) => {
    const mandateId = text(f, "mandateId", 64), id = text(f, "id", 64) || null, pick = (k: string) => text(f, k, 64) || null;
    const saved = await savePerson(u, mandateId, id, {
      key: text(f, "key", 64), agreed: f.get("agreed") === "yes", name: text(f, "name", 200), phone: text(f, "phone", 60), email: text(f, "email", 300), stateId: pick("stateId"), city: text(f, "city", 200), birthDate: optionalDay(f, "birthDate", "the date of birth"),
      education: pick("education"), dra: pick("dra"), draNumber: text(f, "draNumber", 200), monthsAll: months(f, "yearsAll"), monthsCollections: months(f, "yearsCollections"), lastOrg: text(f, "lastOrg", 300), lastOrgType: pick("lastOrgType"), experience: pick("experience"),
      salary: text(f, "salary", 20).replace(/[\s,₹]/g, "") || null, agencyId: pick("agencyId"), phoneOk: f.get("phoneOk") === "yes", accountId: text(f, "accountId", 64) || undefined,
    }, today);
    if ("known" in saved) return { data: { known: saved.known } satisfies PersonAnswer };
    if (saved.movedIn) {
      const { openingId } = await prisma.mandate.findUniqueOrThrow({ where: { id: mandateId }, select: { openingId: true } });
      return { ok: true, data: { id: saved.id, moved: { name: saved.movedIn.name, message: (await signInMessage(openingId))(saved.movedIn) } } satisfies PersonAnswer };
    }
    if (saved.waits) return { ok: true, message: `Saved. ${saved.waits}`, data: { id: saved.id, account: saved.account ?? undefined } satisfies PersonAnswer };
    if (!id) to = `${HERE}/${encodeURIComponent(mandateId)}/${encodeURIComponent(saved.id)}?saved=1`;
    return { ok: true, message: saved.missing.length ? `Saved. Still needed: ${listed(saved.missing)}.` : "Saved.", data: { id: saved.id } satisfies PersonAnswer };
  });
  if (to) redirect(to);
  return r;
}
export async function passPerson(mandateId: string, id: string): Promise<ActionResult> {
  return stay(worker, async (u, { today }) => { await decidePerson(u, String(mandateId), String(id), "PASS", today); return { ok: true }; });
}
export async function refusePerson(_: ActionResult, f: FormData): Promise<ActionResult> {
  return stay(worker, async (u, { today }) => {
    await decidePerson(u, text(f, "mandateId", 64), text(f, "id", 64), { reason: text(f, "reason", 20), note: text(f, "note", 1000) }, today);
    return { ok: true, message: "Turned down." };
  });
}
export async function showSalary(mandateId: string, id: string): Promise<ActionResult> {
  const u = await requireAccess("FIELD", "SEE", ...HIRING_ROLES);
  try {
    return { ok: true, data: await lastSalary(u, String(mandateId), String(id)) }; // without drawing the page again, which would hide it
  } catch (e) {
    if (e instanceof Refused) return { error: e.message };
    throw e;
  }
}

/* ------------------------------ The first visit, and who backs out ------------------------------ */

export async function keepVisit(_: ActionResult, f: FormData): Promise<ActionResult> {
  return hr(async (u) => { await recordVisit(await viewerFor(u), text(f, "id", 64), { on: day(f, "on", "the day of the visit"), caseNumber: text(f, "caseNumber", 200) }); return { ok: true, message: "Saved." }; });
}
export async function dropVisit(id: string): Promise<ActionResult> { return hr(async (u) => { await removeVisit(await viewerFor(u), String(id)); return { ok: true }; }); }
export async function replacePerson(id: string): Promise<ActionResult> { return hr(async (u) => { await replace(await viewerFor(u), String(id)); return { ok: true, message: "Their place is open again." }; }); }

/* ------------------------------ Exceptions ------------------------------ */

export async function askFor(_: ActionResult, f: FormData): Promise<ActionResult> {
  return stay(worker, async (u, { today }) => { await askException(u, text(f, "mandateId", 64), text(f, "id", 64), text(f, "rule", 100), text(f, "why", 2000), today); return { ok: true, message: "Asked. HR answers it." }; });
}
export async function answerAsked(_: ActionResult, f: FormData): Promise<ActionResult> {
  return stay(onlyHr, async (u, { today }) => {
    const says = text(f, "says", 3);
    if (says !== "yes" && says !== "no") throw new Refused("Choose Allow or Refuse.");
    await answerException(u, text(f, "id", 64), { yes: says === "yes", until: says === "yes" ? day(f, "until", "the last day") : null, note: text(f, "note", 2000) }, today);
    return { ok: true, message: "Answered." };
  });
}

/* ------------------------------ Setup ------------------------------ */

export async function keepItem(_: ActionResult, f: FormData): Promise<ActionResult> {
  return run(async (actor) => { await saveFieldItem(actor, text(f, "id", 64) || null, { kind: text(f, "kind", 20) as ListKind, name: text(f, "name", 300), parentId: text(f, "parentId", 64) || null }); return { ok: true, message: "Saved." }; });
}
export async function takeOffItem(id: string, off: boolean): Promise<ActionResult> {
  return run(async (actor) => { await retireFieldItem(actor, String(id), off === true); return { ok: true }; });
}
export async function keepRequired(_: ActionResult, f: FormData): Promise<ActionResult> {
  return run(async (actor) => { await setRequired(actor, Object.keys(MAY_REQUIRE).filter((k) => f.get(`need ${k}`) === "yes")); return { ok: true, message: "Saved. Whoever is in the rounds already stays there." }; });
}
export async function keepStageDays(_: ActionResult, f: FormData): Promise<ActionResult> {
  // The selection form isn't on the page while papers are off, and keeps its days.
  return stay(onlyAdmin, async (_u, actor) => { await setStageDays(actor, Object.fromEntries(WAITS.filter((w) => f.has(w)).map((w) => [w, Number(text(f, w, 9)) || 0]))); return { ok: true, message: "Days saved." }; });
}
export async function switchAskingPapers(_: ActionResult, f: FormData): Promise<ActionResult> {
  return stay(onlyAdmin, async (_u, actor) => { const on = f.get("on") === "yes"; await switchPapers(actor, on); return { ok: true, message: on ? "Papers are on." : "Papers are off." }; });
}
export async function keepPaperWords(_: ActionResult, f: FormData): Promise<ActionResult> {
  return stay(onlyAdmin, async (_u, actor) => { await savePaperWords(actor, { text: text(f, "words", 5000), months: Number(text(f, "months", 9)) || 0 }); return { ok: true, message: "Saved. Whoever agreed before keeps the words they agreed to." }; });
}
export async function keepPaperAsk(_: ActionResult, f: FormData): Promise<ActionResult> {
  return stay(onlyHr, async (_u, actor) => { await savePaperAsk(actor, text(f, "id", 64) || null, { name: text(f, "name", 200), why: text(f, "why", 500), when: text(f, "when", 20) }); return { ok: true, message: "Saved." }; });
}

/* ------------------------------ Papers ------------------------------ */

/* src/lib/field/papers asks who may, at every step. The yes itself is in src/app/my/paper-actions.ts: only the person can say it. */
export async function acceptPaper(id: string): Promise<ActionResult> { return stay(reader, async (u) => { await answerPaper(u, String(id), { yes: true }); return { ok: true }; }); }
export async function askPaperAgain(_: ActionResult, f: FormData): Promise<ActionResult> {
  return stay(reader, async (u) => { await answerPaper(u, text(f, "id", 64), { yes: false, why: text(f, "why", 500) }); return { ok: true, message: "Asked for again." }; });
}
/** The first eight digits or the QR code can be read. */
export async function paperNotCovered(id: string): Promise<ActionResult> {
  return stay(reader, async (u) => { await answerPaper(u, String(id), { yes: false, why: "The first eight digits or the QR code could be read, so we deleted the picture. Please cover them and send it again." }); return { ok: true }; });
}
export async function keepNumbers(_: ActionResult, f: FormData): Promise<ActionResult> {
  return stay(reader, async (u) => { await saveNumbers(u, text(f, "id", 64), { pan: text(f, "pan", 20), last4: text(f, "last4", 20) }); return { ok: true, message: "Saved." }; });
}
export async function showNumbers(id: string): Promise<ActionResult> {
  const n = await openNumbers(await requireAccess("FIELD", "SEE", ...HIRING_ROLES),String(id)); // without drawing the page again, which would hide them
  return n ? { ok: true, data: n } : { error: "There is nothing here for you to open. Reload the page." };
}
export async function makeAuditPack(_: ActionResult, f: FormData): Promise<ActionResult> {
  const r = await hr(async (u) => {
    const by = pickFrom(text(f, "pick", 100));
    if (!by) throw new Refused("Choose a lender, a state or a person first.");
    await makePack(u, text(f, "id", 64), by, { forWhom: text(f, "forWhom", 500), onlyComplete: f.get("which") !== "all" });
    return undefined;
  });
  if (r?.error) return r;
  redirect("/console/packs?made=1");
}

/* ------------------------------ From a sheet ------------------------------ */

const at = (id: string) => `${HERE}/import?${new URLSearchParams({ id })}`;
export async function uploadMandates(_: ActionResult, f: FormData): Promise<ActionResult> {
  return then(async (actor) => {
    const file = f.get("file");
    if (!(file instanceof File) || !file.size) throw new Refused("Choose a file.");
    return at(await startMandates(actor, file, file.name));
  });
}
export async function matchMandateColumns(_: ActionResult, f: FormData): Promise<ActionResult> {
  return then(async (actor) => {
    const id = text(f, "id", 64);
    await matchMandates(actor, id, { columns: Array.from({ length: 200 }, (_x, i) => text(f, `column ${i}`, 40)), kind: (text(f, "kind", 20) || null) as MandateKind | null, entityId: text(f, "entityId", 64), locationId: text(f, "locationId", 64), order: text(f, "order", 3) === "mdy" ? "mdy" : "dmy", openOn: day(f, "openOn", "the open date") });
    return at(id);
  });
}
export async function addUnknownNames(id: string): Promise<ActionResult> { return run(async (actor) => { await addNames(actor, String(id)); return { ok: true }; }); }
export async function bringInMandates(_: ActionResult, f: FormData): Promise<ActionResult> {
  return then(async (actor) => { const id = text(f, "id", 64); await confirmMandates(actor, id, text(f, "digest", 64)); return at(id); });
}
export async function cancelMandateImport(id: string): Promise<ActionResult> { return then(async (actor) => { await cancelMandates(actor, String(id)); return `${HERE}/import`; }); }
export async function undoMandateImport(id: string): Promise<ActionResult> { return then(async (actor) => { await undoMandates(actor, String(id)); return at(String(id)); }); }
