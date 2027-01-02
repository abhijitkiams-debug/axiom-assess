"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { HIRING_ROLES, isId } from "@/lib/access";
import { requireAccess, requireRole, type SessionUser } from "@/lib/auth";
import { levelsFrom, MODULE_KEYS, ticksFrom } from "@/lib/modules";
import { startsOpenings } from "@/lib/openings/reach";
import { Refused } from "@/lib/people/changes";
import { text } from "@/lib/people/form";
import { removeRole, saveRole } from "@/lib/roles/roles";
import { giveOpening, saveUser } from "@/lib/roles/users";
import type { ActionResult } from "./actions";

/* Users and their roles: a Company Admin's alone (roles-and-users BR-2). The rules are in src/lib/roles. */

const ids = (f: FormData, k: string) => f.getAll(k).filter(isId);
async function answer(u: SessionUser, work: (u: SessionUser) => Promise<ActionResult>): Promise<ActionResult> {
  try { return await work(u); } catch (e) { if (e instanceof Refused) return { error: e.message }; throw e; }
}

export async function saveMadeRole(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireRole("SUPER_ADMIN"), id = text(f, "id", 64) || null;
  const r = await answer(u, async () => {
    const { people } = await saveRole(u, {
      id, revision: Number(f.get("revision")), name: text(f, "name", 200), levels: levelsFrom(Object.fromEntries(MODULE_KEYS.map((m) => [m, f.get(m)]))), ticks: ticksFrom(f.getAll("tick")),
    });
    return { ok: true, message: people ? `Saved. It holds from the next click for the ${people === 1 ? "one person" : `${people} people`} with this role.` : "Saved." };
  });
  if (!r?.ok) return r;
  revalidatePath("/console/admins", "layout");
  if (!id) redirect("/console/admins/roles?saved=1");
  return r;
}

export async function removeMadeRole(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireRole("SUPER_ADMIN");
  const r = await answer(u, async () => { await removeRole(u, text(f, "id", 64)); return { ok: true }; });
  if (!r?.ok) return r;
  revalidatePath("/console/admins", "layout");
  redirect("/console/admins/roles");
}

const one = <T extends string>(f: FormData, k: string, of: readonly T[]): T => of.find((x) => x === f.get(k)) ?? of[0];
/** What isn't asked isn't sent, and is then the least there is. */
export async function saveStaffUser(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireRole("SUPER_ADMIN"), id = text(f, "id", 64) || null, email = text(f, "email", 300);
  const r = await answer(u, async () => {
    const x = await saveUser(u, {
      id, name: text(f, "name", 300), email, role: text(f, "role", 100), collegeId: text(f, "collegeId", 64) || null,
      organisations: one(f, "organisations", ["none", "all", "chosen"]), organisationIds: ids(f, "organisation"), openings: one(f, "openings", ["given", "all"]), mandates: one(f, "mandates", ["given", "all"]),
      employees: one(f, "employees", ["none", "everyone", "chosen"]), entityIds: ids(f, "entity"), locationIds: ids(f, "location"),
    });
    const said = [x.joined && "They already sign in as an employee. That account now has this role, and a new password.", id && "Saved. It holds from their next click.", x.teams > 0 && `They are off ${x.teams === 1 ? "one test team" : `${x.teams} test teams`}.`];
    return { ok: true, message: said.filter(Boolean).join(" "), data: { password: x.password, email: email.toLowerCase() } };
  });
  if (!r?.ok) return r;
  revalidatePath("/console/admins", "layout");
  if (text(f, "role", 100) === "EMPLOYEE") redirect("/console/admins?saved=1"); // no longer one of the users, so their page is gone
  return r;
}

/** Whose an opening is, for whoever manages openings and reaches all of them. */
export async function saveOpeningPeople(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireAccess("OPENINGS", "MANAGE", ...HIRING_ROLES), id = text(f, "id", 64);
  const r = await answer(u, async () => {
    if (!startsOpenings(u)) throw new Refused("Only someone who reaches every opening can give one to people.");
    await giveOpening(u, id, ids(f, "person"));
    return { ok: true, message: "Saved. It holds from their next click." };
  });
  if (r?.ok) revalidatePath(`/console/openings/${id}`);
  return r;
}
