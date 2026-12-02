import "server-only";
import { prisma } from "./db";
import type { CertData } from "@/components/Certificate";

export async function certificateData(where: { id?: string; certificateCode?: string }): Promise<(CertData & { candidateId: string }) | null> {
  const at = await prisma.attempt.findFirst({
    where: { ...where, status: { in: ["SUBMITTED", "AUTO_SUBMITTED"] }, assessment: { resultsPublished: true, certificateEnabled: true } },
    include: { candidate: { include: { college: true } }, assessment: true },
  });
  if (!at || !at.certificateCode || at.iq === null) return null;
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
    date: at.submittedAt ?? at.startedAt,
    code: at.certificateCode,
    signatory: s?.certificateSignatory || "Director of Assessments",
    platform: s?.name || "Axiom Assess",
    top,
  };
}
