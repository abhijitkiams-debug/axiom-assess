import "server-only";
import { prisma } from "./db";
import { mergeValues, type CollegeGroups } from "./groups";
import { peopleIn, type Sight } from "./sight";

/** Active colleges with their branches/batches: configured values merged with what candidates actually have. */
export async function collegeGroups(collegeIds?: string[]): Promise<CollegeGroups[]> {
  const colleges = await prisma.college.findMany({
    where: { active: true, ...(collegeIds ? { id: { in: collegeIds } } : {}) },
    select: { id: true, name: true, code: true, departments: true, batches: true },
    orderBy: { name: "asc" },
  });
  const seen = await prisma.user.groupBy({
    by: ["collegeId", "department", "batch"],
    where: { role: "CANDIDATE", collegeId: { in: colleges.map((c) => c.id) } },
  });
  return colleges.map((c) => {
    const mine = seen.filter((s) => s.collegeId === c.id);
    return {
      id: c.id, name: c.name, code: c.code,
      branches: mergeValues(c.departments, mine.map((s) => s.department)),
      batches: mergeValues(c.batches, mine.map((s) => s.batch)),
    };
  });
}

/** Filter choices drawn from candidates with a scored attempt. */
export async function groupOptions(where: { assessmentId?: string; scope?: Sight }) {
  const rows = await prisma.user.groupBy({
    by: ["collegeId", "department", "batch"],
    where: {
      role: "CANDIDATE",
      AND: [peopleIn(where.scope)],
      attempts: { some: { replacedAt: null, status: { in: ["SUBMITTED", "AUTO_SUBMITTED"] }, ...(where.assessmentId ? { assessmentId: where.assessmentId } : {}) } },
    },
  });
  const ids = [...new Set(rows.map((r) => r.collegeId).filter((v): v is string => !!v))];
  const colleges = await prisma.college.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, code: true }, orderBy: { name: "asc" } });
  // "Not set" is exactly null or "", matching candidateWhere's NOT_SET.
  const unset = (v: string | null) => v === null || v === "";
  return {
    colleges,
    batches: mergeValues(rows.map((r) => r.batch)),
    branches: mergeValues(rows.map((r) => r.department)),
    notSetBatch: rows.some((r) => unset(r.batch)),
    notSetBranch: rows.some((r) => unset(r.department)),
  };
}
