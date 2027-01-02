"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { closeAccess, closeOther } from "@/lib/exit/access";
import { manages } from "@/lib/access";
import { cancelExit, changeKind, confirmExit, decideAndOpen, exitFor, openExit,removeExitTask, saveExitTask } from "@/lib/exit/exits";
import { releaseLetter as release, releaseLetters, removeDraft } from "@/lib/exit/letters";
import { decide, extend, setProbation } from "@/lib/exit/probation";
import { removeExitAsk, removeTerm, saveExitAsk, saveTerm, setProbationStart } from "@/lib/exit/setup";
import type { ExitKind } from "@/lib/exit/words";
import { whole } from "@/lib/leave/form";
import { taskInput } from "@/lib/offers/form";
import { findPeople } from "@/lib/people/access";
import { Refused } from "@/lib/people/changes";
import { takeOff } from "@/lib/people/documents";
import type { EmploymentType } from "@/lib/people/fields";
import { day, optionalDay, text, version } from "@/lib/people/form";
import { requireMover, requirePeople } from "@/lib/people/guard";
import type { ActionResult } from "./actions";

/* Probation and leaving, for HR. Who is asking, then one call into src/lib/exit, which checks the person is theirs and not themself. */

const SETUP = "/console/exits/setup?saved=1";
type Seen = Awaited<ReturnType<typeof requirePeople>>;

/** `work` answers with what to say, or where to go. */
async function answer(who: Seen, work: (w: Seen) => Promise<string>): Promise<ActionResult> {
  let said = "";
  try {
    said = await work(who);
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    if (!e.people.length) return { error: e.message };
    return { error: `${e.message} ${(await findPeople(who.viewer, e.people.slice(0, 10))).map((p) => p.name).join(", ")}.` };
  } finally {
    for (const path of ["/console", "/my"]) revalidatePath(path, "layout"); // also after a no: what the page showed may be old
  }
  return said.startsWith("/") ? redirect(said) : { ok: true, message: said };
}
const idOf = (f: FormData) => text(f, "id", 64);
const record = (id: string) => `/console/employees/${encodeURIComponent(id)}?saved=1`;
const exit = (id: string) => `/console/exits/${encodeURIComponent(id)}?saved=1`;

/* ------------------------------ Probation ------------------------------ */

export async function decideProbation(_: ActionResult, f: FormData): Promise<ActionResult> {
  return answer(await requirePeople("PROBATION"), async ({ viewer, user }) => {
    const id = idOf(f), reason = text(f, "reason", 1000), what = text(f, "decision", 20);
    if (what === "END" && !manages(user, "EXITS")) throw new Refused("Ending it starts an exit, which your role doesn’t change.");
    if (what === "END") return exit(await decideAndOpen(viewer, id, text(f, "kind", 20), reason));
    if (what === "EXTEND") await extend(viewer, id, day(f, "endsOn", "the new last day of probation"), reason);
    else if (what === "CONFIRM") await decide(viewer, id, "CONFIRMED", reason);
    else throw new Refused("Choose what you decide.");
    return record(text(f, "employeeId", 64));
  });
}
export async function startProbation(_: ActionResult, f: FormData): Promise<ActionResult> {
  return answer(await requirePeople("PROBATION"),async ({ viewer }) => {
    const id = text(f, "employeeId", 64);
    await setProbation(viewer, id, day(f, "endsOn", "the last day of probation"), text(f, "reason", 1000));
    return record(id);
  });
}

/* ------------------------------ One exit ------------------------------ */

export async function startExit(_: ActionResult, f: FormData): Promise<ActionResult> {
  return answer(await requirePeople("EXITS"), async ({ viewer }) => exit(await openExit(viewer, text(f, "employeeId", 64), { kind: text(f, "kind", 20), note: text(f, "note", 1000) })));
}
/** What is decided about a resignation is an approval, which a company-made role never gives (ADR-016, D2). */
async function decides({ user, viewer }: Seen, id: string) {
  if (user.role === "STAFF" && (await exitFor(viewer, id))?.kind === "RESIGNED") throw new Refused("A resignation is for HR or a Company Admin to decide.");
}
export async function confirmLastDay(_: ActionResult, f: FormData): Promise<ActionResult> {
  return answer(await requirePeople("EXITS"), async (who) => {
    const { viewer } = who;
    await decides(who, idOf(f));
    await confirmExit(viewer, idOf(f), { noticeFrom: optionalDay(f, "noticeFrom", "the day notice was given"), lastDay: day(f, "lastDay", "the last day"), why: text(f, "why", 1000), version: version(f) });
    return exit(idOf(f));
  });
}
export async function changeExitKind(_: ActionResult, f: FormData): Promise<ActionResult> {
  return answer(await requirePeople("EXITS"), async (who) => { await decides(who, idOf(f)); await changeKind(who.viewer,idOf(f), text(f, "kind", 20), text(f, "reason", 1000)); return exit(idOf(f)); });
}
export async function cancelLeaving(_: ActionResult, f: FormData): Promise<ActionResult> {
  return answer(await requirePeople("EXITS"), async (who) => { await decides(who, idOf(f)); await cancelExit(who.viewer,idOf(f), text(f, "reason", 1000)); return exit(idOf(f)); });
}
export async function keepExitTask(_: ActionResult, f: FormData): Promise<ActionResult> {
  return answer(await requirePeople("EXITS"), async ({ viewer }) => { await saveExitTask(viewer, idOf(f), text(f, "task", 64) || null, { ...(await taskInput(viewer, f)), needed: f.get("needed") === "1" }); return exit(idOf(f)); });
}
export async function dropExitTask(id: string, taskId: string): Promise<ActionResult> {
  return answer(await requirePeople("EXITS"), async ({ viewer }) => { await removeExitTask(viewer, String(id), String(taskId)); return exit(String(id)); });
}

/** `userId`: another account with their work email, which HR was shown as still open. */
export async function closeSignIn(_: ActionResult, f: FormData): Promise<ActionResult> {
  return answer(await requirePeople("EXITS"), async ({ viewer }) => {
    const other = text(f, "userId", 64);
    if (other) { await closeOther(viewer, idOf(f), other); return "Closed."; }
    const { closed, stillOpen } = await closeAccess(viewer, idOf(f));
    return [closed.length ? "Closed. They are signed out at their next click." : "They have no sign-in of their own.", stillOpen.length ? `Still open: ${stillOpen.join(", ")}.` : ""].filter(Boolean).join(" ");
  });
}

/* ------------------------------ Letters ------------------------------ */

export async function releaseLeaving(_: ActionResult, f: FormData): Promise<ActionResult> {
  return answer(await requirePeople("EXITS"), async ({ viewer }) => { await releaseLetters(viewer, idOf(f), text(f, "reason", 1000)); return exit(idOf(f)); });
}
export async function releaseLetter(fileId: string): Promise<ActionResult> {
  return answer(await requirePeople("LETTERS"), async ({ viewer }) => { await release(viewer, String(fileId)); return "Released."; });
}
export async function removeLetter(fileId: string): Promise<ActionResult> {
  return answer(await requirePeople("LETTERS"), async ({ viewer }) => { await removeDraft(viewer, String(fileId)); return "Removed."; });
}
/** Takes off a document HR added, with why. */
export async function removeDocument(_: ActionResult, f: FormData): Promise<ActionResult> {
  return answer(await requirePeople("LETTERS"), async ({ viewer }) => { await takeOff(viewer, idOf(f), text(f, "reason", 1000)); return record(text(f, "employeeId", 64)); });
}

/* ------------------------------ Setup, for those who look after everyone (BR-2) ------------------------------ */

const count = (f: FormData, k: string, what: string) => whole(f, k, what) ?? 0;

export async function saveProbationStart(_: ActionResult, f: FormData): Promise<ActionResult> {
  return answer(await requireMover("PROBATION"), async ({ actor }) => { await setProbationStart(actor, f.get("off") === "1" ? null : day(f, "on", "the first joining date")); return SETUP; });
}
/** One entry says both how long probation is and how long notice is. */
const requireTerms = async () => { await requireMover("PROBATION"); return requireMover("EXITS"); };
export async function saveExitTerm(_: ActionResult, f: FormData): Promise<ActionResult> {
  return answer(await requireTerms(),async ({ actor }) => {
    await saveTerm(actor, idOf(f) || null, {
      entityId: text(f, "entityId", 64) || null, employmentType: (text(f, "employmentType", 20) || null) as EmploymentType | null,
      months: count(f, "months", "the months of probation"), noticeDuring: count(f, "noticeDuring", "the days of notice"), noticeAfter: count(f, "noticeAfter", "the days of notice"),
    });
    return SETUP;
  });
}
export async function dropExitTerm(id: string): Promise<ActionResult> {
  return answer(await requireTerms(), async ({ actor }) => { await removeTerm(actor, String(id)); return "Removed."; });
}
export async function saveExitAskTask(_: ActionResult, f: FormData): Promise<ActionResult> {
  return answer(await requireMover("EXITS"), async ({ viewer, actor }) => { await saveExitAsk(actor, idOf(f) || null, { ...(await taskInput(viewer, f)), needed: f.get("needed") === "1", kinds: f.getAll("kinds").map(String) as ExitKind[] }); return SETUP; });
}
export async function dropExitAskTask(id: string): Promise<ActionResult> {
  return answer(await requireMover("EXITS"), async ({ actor }) => { await removeExitAsk(actor, String(id)); return "Removed."; });
}
