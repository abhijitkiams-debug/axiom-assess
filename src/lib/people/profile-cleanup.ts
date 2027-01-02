/** The day an employee's papers, numbers, About and further private details go (employee-profile BR-5, DESIGN section 6). Runs every hour (retention-server). */
import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { peopleWrite, type Tx } from "./changes";
import type { Day } from "./fields";
import { staffPapers } from "./paper-list";

/** So many months after the last day, for who hasn't come back. While no months are set, nothing goes. */
export async function purgeStaffPapers(today: Day): Promise<void> {
  const { months } = await staffPapers();
  if (!months) return;
  const due = (db: Tx | typeof prisma, id?: string) => db.$queryRaw<{ id: string }[]>`
    SELECT e."id" FROM "Employee" e WHERE ${id ? Prisma.sql`e."id" = ${id}` : Prisma.sql`true`}
      AND (EXISTS (SELECT 1 FROM "EmployeeIdentity" i WHERE i."employeeId" = e."id") OR EXISTS (SELECT 1 FROM "EmployeeProfile" p WHERE p."employeeId" = e."id") OR EXISTS (SELECT 1 FROM "EmployeePrivate" v WHERE v."employeeId" = e."id" AND v."more" IS NOT NULL))
      AND EXISTS (SELECT 1 FROM "EmploymentPeriod" q WHERE q."employeeId" = e."id")
      AND NOT EXISTS (SELECT 1 FROM "EmploymentPeriod" q WHERE q."employeeId" = e."id" AND (q."lastDay" IS NULL OR (q."lastDay" + make_interval(months => ${months}::int))::date > ${today}::date))`;
  // One that fails is tried again in an hour, and doesn't stop the rest.
  for (const { id } of await due(prisma)) await peopleWrite(async (tx) => {
    if (!(await due(tx, id)).length) return; // came back meanwhile
    const where = { employeeId: id }, papers = await tx.employeePaper.count({ where });
    await tx.employeeIdentity.deleteMany({ where }); // and the papers with it
    await tx.employeeProfile.deleteMany({ where });
    await tx.employeePrivate.updateMany({ where, data: { more: null } });
    await tx.auditLog.create({ data: { action: "employee.papers.purge", entity: "employee", entityId: id, meta: { papers } } });
  }).catch((e) => console.error(`[retention] papers of an employee were not cleared for ${id}`, e));
}
