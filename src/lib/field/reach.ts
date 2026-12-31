/**
 * The one gate of field hiring (ADR-013): whose mandates the reader sees, and with them whose people. Every function behind a mandate page takes the
 * reader first and asks here. Nobody else reads a mandate or its people.
 */
import { Prisma } from "@prisma/client";
import { isHiringAdmin } from "../access";
import { prisma } from "../db";
import type { SessionUser } from "../session";

export type Reach = { mandates: "all" } | { assigneeId: string };
export type Reader = Pick<SessionUser, "id" | "role">;

export const FIELD_ON = "field.on";
/** Off, there are no mandates and Axiom is as it was (D2). */
export const fieldOn = async (db: Pick<typeof prisma, "setting"> = prisma): Promise<boolean> => (await db.setting.findFirst({ where: { key: FIELD_ON } }))?.value === true;

/** Null: nothing is theirs. */
export async function reachOf(u: Reader): Promise<Reach | null> {
  if (!(isHiringAdmin(u) || u.role === "RECRUITER") || !(await fieldOn())) return null;
  return isHiringAdmin(u) ? { mandates: "all" } : { assigneeId: u.id };
}

/** Over "Mandate" m. */
export const within = (r: Reach): Prisma.Sql => ("assigneeId" in r ? Prisma.sql`m."assigneeId" = ${r.assigneeId}` : Prisma.sql`true`);
