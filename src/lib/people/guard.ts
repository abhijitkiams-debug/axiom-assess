import "server-only";
import { notFound } from "next/navigation";
import { HIRING_ROLES } from "../access";
import { requireRole } from "../auth";
import { viewerFor } from "./access";

/** For employee and structure pages and actions: Company Admin, or HR whom Company Admin has given access. To anyone else they don't exist. */
export async function requirePeople() {
  const u = await requireRole(...HIRING_ROLES);
  const viewer = await viewerFor(u);
  if (!viewer.scope) notFound();
  return { viewer, actor: { id: u.id, today: viewer.today }, admin: u.role === "SUPER_ADMIN" };
}

/** Moving in reaches every record, so only for someone who may see everyone. */
export async function requireMover() {
  const who = await requirePeople();
  if (who.viewer.scope !== "all") notFound();
  return who;
}
