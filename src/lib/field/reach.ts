/**
 * The one gate of field hiring (ADR-013): whose mandates the reader sees, and with them whose people. Every function behind a mandate page takes the
 * reader first and asks here. Nobody else reads a mandate or its people.
 */
import { Prisma } from "@prisma/client";
import { isHiringAdmin } from "../access";
import { may } from "../modules";
import type { SessionUser } from "../session";

export type Reach = { mandates: "all" } | { assigneeId: string };
export type Reader = Pick<SessionUser, "id" | "role" | "staff">;

/** Null: nothing is theirs. */
export const reachOf = (u: Reader): Reach | null =>
  isHiringAdmin(u) || (u.staff?.allMandates && may(u, "FIELD", "SEE")) ? { mandates: "all" } : u.role === "RECRUITER" || may(u, "FIELD", "SEE") ? { assigneeId: u.id } : null;

/** Who opens mandates and gives them out. Reaching only those given to them, a company-made role works those, as a recruiter does. */
export const runsField = (u: Pick<Reader, "role" | "staff">): boolean => isHiringAdmin(u) || (!!u.staff?.allMandates && may(u, "FIELD", "MANAGE"));

/** Who adds people to the mandates they reach and decides about them. */
export const worksField = (u: Pick<Reader, "role" | "staff">): boolean => isHiringAdmin(u) || u.role === "RECRUITER" || may(u, "FIELD", "MANAGE");

/** Over "Mandate" m. */
export const within = (r: Reach): Prisma.Sql => ("assigneeId" in r ? Prisma.sql`m."assigneeId" = ${r.assigneeId}` : Prisma.sql`true`);
