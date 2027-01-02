"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { HIRING_ROLES } from "@/lib/access";
import { requireAccess, type SessionUser } from "@/lib/auth";
import { already, tell } from "@/lib/candidates/already";
import { cancelCandidates, confirmCandidates, mayAddTo, startCandidates } from "@/lib/candidates/import";
import { addProspect, changeProspect, deleteProspect, putInJob } from "@/lib/candidates/prospects";
import { addByHand, detailsFrom } from "@/lib/openings/apply";
import { companyToday } from "@/lib/people/access";
import { Refused, type Actor } from "@/lib/people/changes";
import { refuse, text } from "@/lib/people/form";
import type { Day } from "@/lib/people/fields";
import { rateLimit } from "@/lib/ratelimit";
import { SheetError } from "@/lib/sheets";
import type { ActionResult } from "./actions";

/* People with experience (experienced-candidates): for Company Admin, HR and a role that manages openings. Each action first asks mayAddTo: that job, or, with no job yet, all of them. */

/** The work says where to go next, or what to show here. An upload knows its own job, and asks mayAddTo itself. */
async function run(openingId: string | null | "the upload's", work: (actor: Actor & { today: Day }, u: SessionUser) => Promise<string | ActionResult>): Promise<ActionResult> {
  const u = await requireAccess("OPENINGS", "MANAGE", ...HIRING_ROLES);
  let done: string | ActionResult;
  try {
    if (openingId !== "the upload's" && !(await mayAddTo(u, openingId))) throw new Refused(openingId ? "Job not found. Reload the page." : "Only someone with every opening can keep people with no job yet.");
    done = await work({ id: u.id, today: await companyToday() }, u);
  } catch (e) {
    if (!(e instanceof Refused || e instanceof SheetError)) throw e;
    return { error: e.message };
  }
  if (typeof done !== "string") return done;
  revalidatePath("/console/candidates", "layout");
  revalidatePath("/console/openings", "layout");
  redirect(done);
}
const waiting = (id: string) => `/console/candidates/waiting/${encodeURIComponent(id)}`;
const applicant = (openingId: string, id: string) => `/console/openings/${encodeURIComponent(openingId)}/${encodeURIComponent(id)}`;
/** A job, or "none" for No job yet, which is chosen and never assumed. */
const jobOf = (f: FormData) => { const id = text(f, "openingId", 64); return id === "none" ? null : id || "unchosen"; };

/** Add candidate, and Add someone on a job. Whoever may be here already is pointed out first (BR-2). */
export async function addCandidate(_: ActionResult, f: FormData): Promise<ActionResult> {
  const openingId = jobOf(f);
  if (openingId === "unchosen") return { error: "Choose a job, or “No job yet”." };
  return run(openingId, async (actor, u) => {
    // It also answers who is here already, so nobody may ask without end.
    if (!(await rateLimit(`add-person:u:${u.id}`, 120, 10 * 60_000))) refuse("That’s a lot of people one by one. Wait a few minutes, or upload a file.");
    if (f.get("anyway") !== "yes") {
      const told = await tell(u, await already([detailsFrom(f)]));
      if (told.length) return { data: { told } };
    }
    return openingId ? applicant(openingId, await addByHand(actor, openingId, f)) : waiting(await addProspect(actor, f));
  });
}

export async function changeWaiting(_: ActionResult, f: FormData): Promise<ActionResult> {
  const id = text(f, "id", 64);
  return run(null, async (actor) => { await changeProspect(actor, id, f); return waiting(id); });
}
export async function deleteWaiting(id: string): Promise<ActionResult> {
  return run(null, async (actor) => { await deleteProspect(actor, String(id)); return "/console/candidates?tab=experienced"; });
}
export async function putWaitingInJob(_: ActionResult, f: FormData): Promise<ActionResult> {
  const openingId = text(f, "openingId", 64);
  return run(null, async (actor, u) => {
    if (!openingId || !(await mayAddTo(u, openingId))) refuse("Choose a job.");
    return applicant(openingId, await putInJob(actor, text(f, "id", 64), openingId));
  });
}

/* A file of them. Whose upload it is, and whether they may still add there, src/lib/candidates/import.ts asks at every step. */

const upload = (id = "") => `/console/candidates/upload?kind=experienced${id && `&id=${encodeURIComponent(id)}`}`;

export async function uploadCandidates(_: ActionResult, f: FormData): Promise<ActionResult> {
  const openingId = jobOf(f), file = f.get("file");
  if (openingId === "unchosen") return { error: "Choose a job, or “No job yet”." };
  return run(openingId, async (actor) => {
    if (!(file instanceof File) || !file.size) throw new Refused("Choose a file.");
    if (!(await rateLimit(`import-people:u:${actor.id}`, 10, 10 * 60_000))) refuse("Too many uploads. Try again in a few minutes.");
    return upload(await startCandidates(actor, file, file.name, { openingId, source: text(f, "source", 60), agreed: f.get("agreed") === "yes" }));
  });
}
export async function saveUpload(_: ActionResult, f: FormData): Promise<ActionResult> {
  const id = text(f, "id", 64);
  return run("the upload's", async (actor, u) => { await confirmCandidates(u, actor, id, text(f, "digest", 64), f.getAll("also").map(Number)); return upload(id); });
}
export async function cancelUpload(id: string): Promise<ActionResult> {
  return run("the upload's", async (actor, u) => { await cancelCandidates(u, actor, String(id)); return upload(); });
}
