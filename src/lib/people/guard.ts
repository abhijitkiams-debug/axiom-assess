import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { CONSOLE_ROLES, HIRING_ROLES } from "../access";
import { requireRole } from "../auth";
import { viewerFor } from "./access";

/** For employee and structure pages and actions: Company Admin, or HR whom Company Admin has given access. To anyone else they don't exist. */
export async function requirePeople() {
  const u = await requireRole(...HIRING_ROLES);
  const viewer = await viewerFor(u);
  if (!viewer.scope) notFound();
  return { viewer, actor: { id: u.id, today: viewer.today }, admin: u.role === "SUPER_ADMIN" };
}

/** For /my: whoever signs in to a record of their own, whatever their role. To anyone else those pages don't exist. Asked once per page. */
export const requireEmployee = cache(async () => {
  const user = await requireRole(...CONSOLE_ROLES, "CANDIDATE", "EMPLOYEE");
  const viewer = await viewerFor(user);
  if (!viewer.employeeId) notFound();
  return { user, viewer, actor: { id: user.id, today: viewer.today }, id: viewer.employeeId };
});

/** Moving in reaches every record, so only for someone who may see everyone. */
export async function requireMover() {
  const who = await requirePeople();
  if (who.viewer.scope !== "all") notFound();
  return who;
}
