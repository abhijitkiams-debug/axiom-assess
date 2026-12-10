import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { rankings } from "./engine/attempt";
import { candidateWhere, mergeValues, type GroupFilter } from "./groups";
import { combineRows } from "./combined";

/**
 * combined-ranking: every picked test's own ranking (percentile over everyone who finished it, unfiltered),
 * then the group filter, then one list. Read-only.
 */
export async function combinedRanking(testIds: string[], filter: GroupFilter) {
  const tests = await prisma.assessment.findMany({ where: { id: { in: testIds } }, select: { id: true, title: true }, orderBy: { title: "asc" } });
  const perTest = await Promise.all(tests.map(async (t) => ({ t, rows: await rankings(t.id) })));
  const filtered = filter.collegeId !== undefined || filter.batch !== undefined || filter.department !== undefined || !!filter.jobRole;
  const allowed = filtered
    ? new Set((await prisma.user.findMany({ where: { role: "CANDIDATE", ...(candidateWhere(filter) as Prisma.UserWhereInput) }, select: { id: true } })).map((x) => x.id))
    : null;
  const all = perTest.flatMap(({ t, rows }) =>
    rows.map((r) => ({
      userId: r.candidateId,
      name: r.candidate.name,
      loginId: r.candidate.loginId,
      email: r.candidate.email,
      rollNumber: r.candidate.rollNumber,
      collegeId: r.candidate.collegeId,
      college: r.candidate.college,
      department: r.candidate.department,
      batch: r.candidate.batch,
      roles: r.candidate.jobRoles.map((j) => j.role.name).sort(),
      testId: t.id,
      testTitle: t.title,
      score: r.combined ?? r.iq ?? null,
      percentile: r.cohortPercentile,
      takers: r.cohortSize,
    })),
  );
  const colleges = new Map<string, { id: string; name: string }>();
  for (const r of all) if (r.collegeId && r.college) colleges.set(r.collegeId, { id: r.collegeId, name: r.college.name });
  return {
    tests,
    noResults: perTest.filter((x) => x.rows.length === 0).map((x) => x.t.title),
    rows: combineRows(allowed ? all.filter((r) => allowed.has(r.userId)) : all),
    options: {
      colleges: [...colleges.values()].sort((a, b) => a.name.localeCompare(b.name)),
      branches: mergeValues(all.map((r) => r.department)),
      batches: mergeValues(all.map((r) => r.batch)),
    },
  };
}
