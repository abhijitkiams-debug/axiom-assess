/**
 * The one gate of field hiring (ADR-013): whose mandates the reader sees, and with them whose people. Every function behind a mandate page takes the
 * reader first and asks here. Nobody else reads a mandate or its people.
 */
import { Prisma } from "@prisma/client";
import { isHiringAdmin } from "../access";
import type { SessionUser } from "../session";

export type Reach = { mandates: "all" } | { assigneeId: string };
export type Reader = Pick<SessionUser, "id" | "role">;

/** Null: nothing is theirs. */
export const reachOf = (u: Reader): Reach | null => (isHiringAdmin(u) ? { mandates: "all" } : u.role === "RECRUITER" ? { assigneeId: u.id } : null);

/** Over "Mandate" m. */
export const within = (r: Reach): Prisma.Sql => ("assigneeId" in r ? Prisma.sql`m."assigneeId" = ${r.assigneeId}` : Prisma.sql`true`);
