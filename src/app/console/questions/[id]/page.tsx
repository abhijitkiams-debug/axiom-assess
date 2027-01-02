import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { HIRING_ROLES } from "@/lib/access";
import { CATEGORY_LABEL, type QOption } from "@/lib/bank/types";
import { DSA_SECTION } from "@/lib/engine/dsa";
import QuestionView from "@/components/QuestionView";
import QuestionForm from "@/components/QuestionForm";
import { ActionButton } from "@/components/forms";
import { Badge, Card, PageHeader } from "@/components/ui";
import { toggleQuestion } from "../../actions";

export default async function QuestionPage({ params }: { params: { id: string } }) {
  await requireAccess("QUESTIONS", "SEE", ...HIRING_ROLES);
  const q = await prisma.question.findUnique({ where: { id: params.id }, include: { subject: { select: { name: true } } } });
  if (!q) notFound();
  const dsaLabel = q.dsaSection ? `DSA + LLD · Test ${q.dsaVariant} · ${DSA_SECTION[q.dsaSection].label}` : null;
  const options = q.options as unknown as QOption[];
  return (
    <>
      <PageHeader
        kicker={<Link href="/console/questions" className="hover:underline">← Question bank</Link>}
        title={q.code}
        subtitle={<span className="flex flex-wrap gap-2"><Badge tone="brand">{q.category ? CATEGORY_LABEL[q.category] : dsaLabel ?? q.subject?.name ?? "Subject"}</Badge><Badge>Level {q.difficulty}</Badge>{q.difficultySource === "AI" && <Badge tone="amber">AI-rated</Badge>}<Badge>{q.source.toLowerCase().replace("_", " ")}</Badge>{q.active ? <Badge tone="green">active</Badge> : <Badge tone="red">inactive</Badge>}</span>}
        actions={<ActionButton className="btn-outline" action={toggleQuestion.bind(null, q.id)}>{q.active ? "Retire question" : "Activate question"}</ActionButton>}
      />
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Preview (answer highlighted)">
          <QuestionView id={q.id} stem={q.stem} figure={q.figure} options={options} answer={q.answer} />
          <p className="mt-4 rounded-xl bg-ink-50 p-3 text-sm text-ink-600"><b>Explanation.</b> {q.explanation}</p>
          <p className="mt-3 text-xs text-ink-400">Served {q.timesServed}× · {q.timesServed ? Math.round((q.timesCorrect / q.timesServed) * 100) : 0}% correct · tags: {q.tags.join(", ") || "—"}</p>
        </Card>
        <Card title="Edit">
          <QuestionForm q={{ id: q.id, category: q.category, subjectName: dsaLabel ?? (q.subjectId ? q.subject?.name ?? "Subject" : null), difficulty: q.difficulty, stem: q.stem, options, answer: q.answer, explanation: q.explanation, tags: q.tags, active: q.active }} />
        </Card>
      </div>
    </>
  );
}
