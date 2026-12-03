import "server-only";
import { prisma } from "./db";
import type { CertData } from "@/components/Certificate";
import type { SubjectScores } from "./engine/subjects";

export async function certificateData(where: { id?: string; certificateCode?: string }): Promise<(CertData & { candidateId: string }) | null> {
  const at = await prisma.attempt.findFirst({
    where: { ...where, status: { in: ["SUBMITTED", "AUTO_SUBMITTED"] }, assessment: { resultsPublished: true, certificateEnabled: true } },
    include: { candidate: { include: { college: true } }, assessment: true },
  });
  if (!at || !at.certificateCode) return null;
  const subjects = Object.values((at.subjectScores ?? {}) as Partial<SubjectScores>) as SubjectScores[string][];
  if (at.iq === null && subjects.length === 0) return null; // nothing to certify
  const s = (await prisma.setting.findUnique({ where: { key: "platform" } }))?.value as { name?: string; certificateSignatory?: string } | undefined;
  const cs = (at.categoryScores ?? {}) as Record<string, { accuracy: number; total: number }>;
  const top = Object.entries(cs).filter(([, v]) => v.total >= 2).sort((a, b) => b[1].accuracy - a[1].accuracy).slice(0, 2).map(([c]) => c);
  return {
    candidateId: at.candidateId,
    name: at.candidate.name,
    college: at.candidate.college?.name ?? "",
    title: at.assessment.title,
    iq: at.iq,
    percentile: at.normPercentile ?? 50,
    subjects: subjects.map((s) => ({ name: s.name, percent: s.percent, passed: s.passed })),
    date: at.submittedAt ?? at.startedAt,
    code: at.certificateCode,
    signatory: s?.certificateSignatory || "Director of Assessments",
    platform: s?.name || "Axiom Assess",
    top,
  };
}
