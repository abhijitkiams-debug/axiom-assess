import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { clientPaper, finalizeAttempt, GRACE_MS, type AnswerMap } from "@/lib/engine/attempt";
import { parseProctoring } from "@/lib/engine/config";
import TestRoom from "@/components/TestRoom";

export const dynamic = "force-dynamic";

export default async function AttemptPage({ params }: { params: { id: string } }) {
  const u = await requireRole("CANDIDATE");
  const at = await prisma.attempt.findUnique({ where: { id: params.id }, include: { assessment: { select: { title: true, proctoring: true } } } });
  if (!at || at.candidateId !== u.id) notFound();
  if (at.status === "IN_PROGRESS" && Date.now() > at.deadlineAt.getTime() + GRACE_MS) await finalizeAttempt(at.id, "AUTO_SUBMITTED", "Time expired");
  if (at.status !== "IN_PROGRESS" || Date.now() > at.deadlineAt.getTime() + GRACE_MS) redirect(`/me/results/${at.id}`);
  const paper = await clientPaper(at);
  return (
    <TestRoom
      attemptId={at.id}
      title={at.assessment.title}
      paper={JSON.parse(JSON.stringify(paper))}
      initialAnswers={(at.answers ?? {}) as AnswerMap}
      initialIndex={at.currentIndex}
      deadline={at.deadlineAt.getTime()}
      serverNow={Date.now()}
      proctoring={parseProctoring(at.assessment.proctoring)}
      candidateName={u.name}
    />
  );
}
