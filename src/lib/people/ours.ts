/**
 * Do we employ them? Off-role people work here on an agency's payroll (field-hiring D10): papers, access, training, a manager and an exit are the
 * same as everyone's; leave, attendance, policies to accept and our letters are not. The time here they are in decides; it names the agency.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "../db";

/** For a query over `employees_as_of(day) t`. The timeline says the same for any day (time/timeline.ts). */
export const OURS = Prisma.sql`NOT EXISTS (SELECT 1 FROM "EmploymentPeriod" w WHERE w."employeeId" = t."id" AND w."joinedOn" = t."joinedOn" AND w."employerId" IS NOT NULL)`;

export const NOT_OUR_LETTER = "They are on an agency’s payroll, so their letters come from the agency.";
/** Which of these people, in the time here their row is of, an agency employs. */
export async function offRole(people: { id: string; joinedOn: Date }[]): Promise<Set<string>> {
  const rows = await prisma.employmentPeriod.findMany({ where: { employerId: { not: null }, OR: people.map((p) => ({ employeeId: p.id, joinedOn: p.joinedOn })) }, select: { employeeId: true } });
  return new Set(rows.map((r) => r.employeeId));
}
