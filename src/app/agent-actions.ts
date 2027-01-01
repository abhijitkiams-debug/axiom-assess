"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/app/console/actions";
import { CONSOLE_ROLES, HIRING_ROLES } from "@/lib/access";
import { askAgain, giveBack } from "@/lib/agent/desk";
import { said } from "@/lib/agent/list";
import { dropNumber, giveNumber, wantReminders } from "@/lib/agent/reminders";
import { agreeWords, nameAnswerers, startAgent, stopAgent, switchKind } from "@/lib/agent/setup";
import { isKind } from "@/lib/agent/words";
import { requireRole } from "@/lib/auth";
import { companyToday } from "@/lib/people/access";
import { Refused } from "@/lib/people/changes";
import type { Day } from "@/lib/people/fields";
import { text } from "@/lib/people/form";
import { requireEmployee } from "@/lib/people/guard";
import type { Role, SessionUser } from "@/lib/session";

/* Whose message it is, and who answers for the agent, is asked in src/lib/agent at every step (agent-chases DESIGN section 9). */

const ANYONE = [...CONSOLE_ROLES, "CANDIDATE", "EMPLOYEE"] as const;
async function stay(roles: readonly Role[], work: (u: SessionUser, today: Day) => Promise<string | undefined>): Promise<ActionResult> {
  const u = await requireRole(...roles);
  let message: string | undefined;
  try {
    message = await work(u, await companyToday());
  } catch (e) {
    if (e instanceof Refused) return { error: e.message };
    throw e;
  }
  for (const path of ["/console", "/my", "/me"]) revalidatePath(path, "layout"); // the count in the menu too
  return { ok: true, message };
}

/** What became of a message. `things`: those that stood in it, or those that are wrong. */
export async function sayWhat(id: string, what: string, things: string[]): Promise<ActionResult> {
  return stay(ANYONE, async (u, today) => {
    const ids = Array.isArray(things) ? things.map(String).slice(0, 1000) : [];
    if (what === "WRONG") return void (await said(u, String(id), { wrong: ids }, today));
    if (what !== "SENT" && what !== "TOLD" && what !== "AWAY") throw new Refused("Choose what happened.");
    await said(u, String(id), what, today, ids);
  });
}

export async function giveMessageBack(id: string): Promise<ActionResult> { return stay(HIRING_ROLES, async (u, today) => void (await giveBack(u, String(id), today))); }
export async function askOnceMore(id: string): Promise<ActionResult> { return stay(HIRING_ROLES, async (u) => void (await askAgain(u, String(id)))); }

export async function switchAgent(_: ActionResult, f: FormData): Promise<ActionResult> {
  return stay(HIRING_ROLES, async (u, today) => { const on = f.get("on") === "yes"; await (on ? startAgent : stopAgent)(u, today); return on ? "The agent is on. It writes at 9:00 on working days." : "Stopped. Every list is empty."; });
}
export async function switchAgentKind(_: ActionResult, f: FormData): Promise<ActionResult> {
  return stay(HIRING_ROLES, async (u, today) => {
    const kind = text(f, "kind", 40);
    if (!isKind(kind)) throw new Refused("That page was not found.");
    await switchKind(u, kind, f.get("on") === "yes", today);
    return undefined;
  });
}

/* In Settings: Company Admin alone */

export async function saveAnswerers(_: ActionResult, f: FormData): Promise<ActionResult> {
  return stay(["SUPER_ADMIN"], async (u) => { await nameAnswerers(u, text(f, "accountable", 64), text(f, "standIn", 64)); return "Saved."; });
}
export async function saveAgentWords(_: ActionResult, f: FormData): Promise<ActionResult> {
  return stay(["SUPER_ADMIN"], async (u, today) => { const yes = f.get("yes") === "yes"; await agreeWords(u, yes, today); return yes ? "Noted. Candidates agree to these words from now on." : "Taken back. Candidates are not written to."; });
}

/* One's own reminders */

export async function saveMyNumber(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { user } = await requireEmployee();
  return stay(ANYONE, async () => { await giveNumber(user.id, text(f, "number", 40), f.get("yes") === "on"); return "Saved."; });
}
export async function removeMyNumber(): Promise<ActionResult> { return stay(ANYONE, async (u) => void (await dropNumber(u.id))); }
export async function saveMyReminders(_: ActionResult, f: FormData): Promise<ActionResult> {
  return stay(ANYONE, async (u) => { const on = f.get("on") === "yes"; await wantReminders(u.id, on); return on ? "You may get reminders again." : "Nobody is asked to remind you any more."; });
}
