import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { canTake, windowState } from "@/lib/engine/attempt";
import { parseProctoring } from "@/lib/engine/config";
import PreCheck from "@/components/PreCheck";
import { totalQuestions } from "@/lib/subjects";

export const dynamic = "force-dynamic";

export default async function Prepare({ params }: { params: { id: string } }) {
  const u = await requireRole("CANDIDATE");
  const a = await canTake(u.id, params.id);
  if (!a) notFound();
  const attempt = a.attempts[0];
  return (
    <main className="mx-auto max-w-4xl px-5 py-10">
      <PreCheck
        assessment={{ id: a.id, title: a.title, instructions: a.instructions, durationMinutes: a.durationMinutes, questionCount: totalQuestions(a.questionCount, a.subjectMix), negativeMarking: a.negativeMarking, open: windowState(a) === "open" }}
        proctoring={parseProctoring(a.proctoring)}
        candidateName={u.name}
        existing={attempt ? { id: attempt.id, status: attempt.status } : null}
      />
    </main>
  );
}
