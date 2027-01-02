import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { CONSOLE_ROLES, HIRING_ROLES } from "../access";
import { requireAccess, requireRole } from "../auth";
import { heldBy } from "../desks/assets";
import { tick, type Level, type Module, type Tick } from "../modules";
import { offerModule } from "../offers/reach";
import type { SessionUser } from "../session";
import { viewerFor, viewerWith, type Viewer } from "./access";

/**
 * For employee and structure pages and actions: Company Admin, or HR whom Company Admin has given access, or a company-made role that has the module and
 * somebody to look after. To anyone else they don't exist. Without a module it is for the first two only: what a role never gives, such as an approval.
 * `also`: what such a role must be ticked for as well.
 */
export async function requirePeople(module?: Module, level: Level = "MANAGE", also?: Tick) {
  const u = await (module ? requireAccess(module, level, ...HIRING_ROLES) : requireRole(...HIRING_ROLES));
  if (also && !tick(u, also)) notFound();
  const viewer = await viewerFor(u, undefined, module);
  if (!viewer.scope) notFound();
  return { user: u, viewer, actor: { id: u.id, today: viewer.today }, admin: u.role === "SUPER_ADMIN" };
}

/** An offer's page, for who has Offers or Joining. */
export const requireOffer = async () => requirePeople(offerModule(await requireRole(...HIRING_ROLES, "STAFF")), "SEE");

/** The company's own structure and groups decide for everyone, so a company-made role changes them only when it looks after everyone. HR as before. */
export const shapes = (u: { role: string }, v: Pick<Viewer, "scope">) => u.role !== "STAFF" || v.scope === "all";
export async function requireStructure(level: Level = "MANAGE") {
  const who = await requirePeople("EMPLOYEES", level);
  if (!shapes(who.user, who.viewer)) notFound();
  return who;
}

const kept = cache((): { viewer?: Promise<Viewer> } => ({}));
/** Who is signed in, as their own pages and the frame around every page see them. One request has one; asked once. */
export const viewerOf = (u: SessionUser): Promise<Viewer> => (kept().viewer ??= viewerFor(u));

/** For /my: whoever signs in to a record of their own, whatever their role. To anyone else those pages don't exist. Asked once per page. */
export const requireEmployee = cache(async () => {
  const user = await requireRole(...CONSOLE_ROLES, "CANDIDATE", "EMPLOYEE");
  const viewer = await viewerOf(user);
  if (!viewer.employeeId) notFound();
  return { user, viewer, actor: { id: user.id, today: viewer.today }, id: viewer.employeeId };
});

/** What the signed-in person holds. The menu and the page both need it; asked once per page. */
export const myItems = cache(async (id: string) => (await heldBy([id])).get(id) ?? []);

/** For what a desk does: someone with a record of their own, or whoever looks after everyone. Which desk is for lib/desks to decide. */
export async function requireDesk() {
  const viewer = await viewerWith(await requireRole(...CONSOLE_ROLES, "CANDIDATE", "EMPLOYEE"), "ASSETS");
  if (!viewer.employeeId && viewer.scope !== "all") notFound();
  return { viewer };
}

/** Moving in and setting up reach every record, so only for someone who may see everyone. */
export async function requireMover(module: Module, level?: Level) {
  const who = await requirePeople(module, level);
  if (who.viewer.scope !== "all") notFound();
  return who;
}
