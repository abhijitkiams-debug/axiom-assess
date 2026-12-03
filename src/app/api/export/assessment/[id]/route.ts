import { NextResponse } from "next/server";
import { apiUser, audit, collegeScope } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { rankings } from "@/lib/engine/attempt";
import type { AttemptItem } from "@/lib/engine/select";
import type { SubjectScores } from "@/lib/engine/subjects";
import { CATEGORIES, CATEGORY_LABEL } from "@/lib/bank/types";
import { neutralise } from "@/lib/sheets";

const esc = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  // neutralise spreadsheet formula injection and quote CSV
  const safe = neutralise(s);
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export async function GET(req: Request, { params }: { params: { id: string } }) {
  const u = await apiUser("SUPER_ADMIN", "COLLEGE_ADMIN");
  if (!u) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const a = await prisma.assessment.findUnique({ where: { id: params.id }, include: { assignments: { select: { collegeId: true } } } });
  const scope = collegeScope(u);
  if (!a || (scope && a.collegeId !== scope && !a.assignments.some((x) => x.collegeId === scope))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const dept = new URL(req.url).searchParams.get("dept");
  const rows = (await rankings(a.id, scope)).filter((r) => !dept || r.candidate.department === dept);
  const subjects = await prisma.subject.findMany({ where: { id: { in: Object.keys((a.subjectMix ?? {}) as object) } }, select: { id: true, name: true }, orderBy: { name: "asc" } });
  // "Rank" is the combined rank (FR-031a); "Correct"/"Total" count IQ questions only.
  const header = ["Rank", "Name", "Login ID", "Email", "Roll number", "College", "Department", "Batch", "Correct", "Total", "Accuracy %", "IQ", "Norm percentile", "Cohort percentile", ...subjects.flatMap((s) => [`${s.name} score`, `${s.name} %`, `${s.name} pass`]), ...(subjects.length ? ["Overall"] : []), "Integrity", "Violations", "Status", "Started", "Submitted", "Certificate", ...CATEGORIES.map((c) => `${CATEGORY_LABEL[c]} %`)];
  const lines = rows.map((r) => {
    const cs = (r.categoryScores ?? {}) as Record<string, { accuracy: number }>;
    const ss = (r.subjectScores ?? {}) as Partial<SubjectScores>;
    return [
      r.rank, r.candidate.name, r.candidate.loginId ?? "", r.candidate.email ?? "", r.candidate.rollNumber, r.candidate.college?.code, r.candidate.department, r.candidate.batch,
      r.correctCount, (r.items as unknown as AttemptItem[]).filter((i) => !i.s).length, Math.round((r.accuracy ?? 0) * 1000) / 10, r.iq, r.normPercentile, r.cohortPercentile,
      ...subjects.flatMap((s) => {
        const v = ss[s.id];
        return v ? [v.score, Math.round(v.percent * 10) / 10, v.passed === null ? "" : v.passed ? "pass" : "fail"] : ["", "", ""];
      }),
      ...(subjects.length ? [r.combined ?? ""] : []),
      r.integrityScore, r.violationCount, r.status, r.startedAt.toISOString(), r.submittedAt?.toISOString(), r.certificateCode,
      ...CATEGORIES.map((c) => (cs[c] ? Math.round(cs[c].accuracy * 1000) / 10 : "")),
    ].map(esc).join(",");
  });
  await audit(u.id, "export", "assessment", a.id, { rows: rows.length });
  const name = `${a.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-results.csv`;
  return new NextResponse([header.map(esc).join(","), ...lines].join("\n"), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store" },
  });
}
