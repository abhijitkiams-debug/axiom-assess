import { NextResponse } from "next/server";
import { apiAccess, audit } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { attemptsIn } from "@/lib/drive-access";
import { tick } from "@/lib/modules";
import { ownCollege, sightOf, testsIn } from "@/lib/sight";
import { rankings } from "@/lib/engine/attempt";
import type { AttemptItem } from "@/lib/engine/select";
import type { SubjectScores } from "@/lib/engine/subjects";
import { CATEGORIES } from "@/lib/bank/types";
import { exportHeader } from "@/lib/export-columns";
import { resultSections } from "@/lib/engine/dsa";
import { neutralise } from "@/lib/sheets";
import { groupFileName, parseGroupFilter } from "@/lib/groups";

const esc = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  // neutralise spreadsheet formula injection and quote CSV
  const safe = neutralise(s);
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export async function GET(req: Request, { params }: { params: { id: string } }) {
  const u = await apiAccess("TESTS", "SEE", "SUPER_ADMIN", "HR", "COLLEGE_ADMIN");
  if (!u || !tick(u, "DOWNLOADS")) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const scope = sightOf(u);
  const a = await prisma.assessment.findFirst({ where: { AND: [{ id: params.id }, testsIn(scope)] } });
  if (!a) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const sp = new URL(req.url).searchParams;
  // Server authority: a College Admin's ?college= is ignored (the forced scope wins).
  const filter = parseGroupFilter({ college: sp.get("college"), batch: sp.get("batch"), dept: sp.get("dept"), role: sp.get("role") }, ownCollege(scope));
  const rows = await rankings(a.id, filter, await attemptsIn(scope));
  const college = filter.collegeId ? await prisma.college.findUnique({ where: { id: filter.collegeId }, select: { code: true } }) : null;
  const dsa = a.kind === "DSA_LLD";
  // DSA + LLD: sections stand in for subjects, "Overall" is the total out of 100, Variant goes last (dsa-lld FR-7).
  const subjects = dsa ? resultSections(rows.map((r) => r.subjectScores)).map((x) => ({ id: x.key as string, name: x.label })) : await prisma.subject.findMany({ where: { id: { in: Object.keys((a.subjectMix ?? {}) as object) } }, select: { id: true, name: true }, orderBy: { name: "asc" } });
  // "Rank" is the combined rank (FR-031a); "Correct"/"Total" count IQ questions only.
  const header = [...exportHeader(subjects), ...(dsa ? ["Variant"] : []), "Roles"];
  const lines = rows.map((r) => {
    const cs = (r.categoryScores ?? {}) as Record<string, { accuracy: number }>;
    const ss = (r.subjectScores ?? {}) as Partial<SubjectScores>;
    return [
      r.rank, r.candidate.name, r.candidate.loginId ?? "", r.candidate.email ?? "", r.candidate.rollNumber, r.candidate.college?.code, r.candidate.department, r.candidate.batch,
      r.correctCount, (r.items as unknown as AttemptItem[]).filter((i) => dsa || !i.s).length, Math.round((r.accuracy ?? 0) * 1000) / 10, r.iq, r.normPercentile, r.cohortPercentile,
      ...subjects.flatMap((s) => {
        const v = ss[s.id];
        return v ? [v.score, Math.round(v.percent * 10) / 10, v.passed === null ? "" : v.passed ? "pass" : "fail"] : ["", "", ""];
      }),
      ...(subjects.length ? [r.combined ?? ""] : []),
      r.integrityScore, r.violationCount, r.status, r.startedAt.toISOString(), r.submittedAt?.toISOString(), r.certificateCode,
      ...CATEGORIES.map((c) => (cs[c] ? Math.round(cs[c].accuracy * 1000) / 10 : "")),
      ...(dsa ? [r.variant ?? ""] : []),
      r.candidate.jobRoles.map((j) => j.role.name).sort().join("; "),
    ].map(esc).join(",");
  });
  await audit(u.id, "export", "assessment", a.id, { rows: rows.length });
  // A null filter reads "Not set"; undefined (All) drops the part. The export is CSV, so swap groupFileName's .xlsx.
  const part = (v: string | null | undefined) => (v === null ? "Not set" : v);
  const name = groupFileName(a.title, [college?.code, part(filter.batch), part(filter.department)]).replace(/\.xlsx$/, "-results.csv");
  return new NextResponse([header.map(esc).join(","), ...lines].join("\n"), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store" },
  });
}
