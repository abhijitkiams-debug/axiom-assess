import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { CONSOLE_ROLES, HIRING_ROLES } from "../access";
import { requireRole } from "../auth";
import { heldBy } from "../desks/assets";
import { viewerFor } from "./access";

/** For employee and structure pages and actions: Company Admin, or HR whom Company Admin has given access. To anyone else they don't exist. */
export async function requirePeople() {
  const u = await requireRole(...HIRING_ROLES);
  const viewer = await viewerFor(u);
  if (!viewer.scope) notFound();
  return { user: u, viewer, actor: { id: u.id, today: viewer.today }, admin: u.role === "SUPER_ADMIN" };
}

/** For /my: whoever signs in to a record of their own, whatever their role. To anyone else those pages don't exist. Asked once per page. */
export const requireEmployee = cache(async () => {
  const user = await requireRole(...CONSOLE_ROLES, "CANDIDATE", "EMPLOYEE");
  const viewer = await viewerFor(user);
  if (!viewer.employeeId) notFound();
  return { user, viewer, actor: { id: user.id, today: viewer.today }, id: viewer.employeeId };
});

/** What the signed-in person holds. The menu and the page both need it; asked once per page. */
export const myItems = cache(async (id: string) => (await heldBy([id])).get(id) ?? []);

/** For what a desk does: someone with a record of their own, or whoever looks after everyone. Which desk is for lib/desks to decide. */
export async function requireDesk() {
  const viewer = await viewerFor(await requireRole(...CONSOLE_ROLES, "CANDIDATE", "EMPLOYEE"));
  if (!viewer.employeeId && viewer.scope !== "all") notFound();
  return { viewer };
}

/** Moving in reaches every record, so only for someone who may see everyone. */
export async function requireMover() {
  const who = await requirePeople();
  if (who.viewer.scope !== "all") notFound();
  return who;
}
