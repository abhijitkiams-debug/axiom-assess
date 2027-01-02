import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { sees } from "@/lib/access";
import SubjectForm from "@/components/SubjectForm";
import ImportQuestions from "@/components/ImportQuestions";
import { aiEnabled } from "@/lib/ai";
import { ActionButton } from "@/components/forms";
import { Badge, Card, PageHeader } from "@/components/ui";
import { toggleSubject } from "../../actions";

export const dynamic = "force-dynamic";

export default async function SubjectPage({ params }: { params: { id: string } }) {
  const u = await requireAccess("QUESTIONS", "SEE", "SUPER_ADMIN", "HR", "COLLEGE_ADMIN");
  if (!sees(u, "QUESTIONS")) notFound(); // BR-008
  const s = await prisma.subject.findUnique({ where: { id: params.id } });
  if (!s) notFound();
  const byLevel = await prisma.question.groupBy({ by: ["difficulty"], where: { subjectId: s.id, active: true }, _count: true });
  return (
    <>
      <PageHeader
        kicker={<Link href="/console/subjects" className="hover:underline">← Subjects</Link>}
        title={s.name}
        subtitle={s.active ? <Badge tone="green">active</Badge> : <Badge tone="red">inactive</Badge>}
        actions={<ActionButton className="btn-outline" action={toggleSubject.bind(null, s.id)}>{s.active ? "Deactivate" : "Activate"}</ActionButton>}
      />
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Active questions by difficulty">
          <div className="grid grid-cols-5 gap-3">
            {[1, 2, 3, 4, 5].map((d) => (
              <Link key={d} href={`/console/questions?subject=${s.id}&d=${d}`} className="card p-3 text-center transition hover:shadow-lift">
                <div className="font-display text-xl font-semibold tabular-nums">{byLevel.find((x) => x.difficulty === d)?._count ?? 0}</div>
                <div className="mt-0.5 text-[11px] text-ink-500">L{d}</div>
              </Link>
            ))}
          </div>
        </Card>
        <Card title="Edit"><SubjectForm s={s} /></Card>
        <Card title="Import questions"><ImportQuestions subjectId={s.id} aiOn={await aiEnabled()} /></Card>
      </div>
    </>
  );
}
