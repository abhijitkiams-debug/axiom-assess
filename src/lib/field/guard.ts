import "server-only";
import { notFound } from "next/navigation";
import { HIRING_ROLES } from "../access";
import { requireAccess } from "../auth";
import { runsField } from "./reach";

/** For opening mandates, giving them out, and field hiring's own lists: HR, or a company-made role that manages all mandates. To anyone else they don't exist. */
export async function requireRunner() {
  const u = await requireAccess("FIELD", "MANAGE", ...HIRING_ROLES);
  if (!runsField(u)) notFound();
  return u;
}
