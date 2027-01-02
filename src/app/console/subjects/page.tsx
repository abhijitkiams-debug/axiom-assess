import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { sees } from "@/lib/access";
import SubjectForm from "@/components/SubjectForm";
import { ActionButton } from "@/components/forms";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";
import { toggleSubject } from "../actions";
import { DSA_SECTIONS } from "@/lib/engine/dsa";

export const dynamic = "force-dynamic";

export default async function Subjects() {
  const u = await requireAccess("QUESTIONS", "SEE", "SUPER_ADMIN", "HR", "COLLEGE_ADMIN");
  if (!sees(u, "QUESTIONS")) notFound(); // BR-008
  const [subjects, dsaCounts] = await Promise.all([
    prisma.subject.findMany({
      orderBy: { name: "asc" },
      include: { _count: { select: { questions: { where: { active: true } } } } },
    }),
    // dsa-lld-placement FR-6: DSA + LLD is listed here but is not a Subject row.
    prisma.question.groupBy({ by: ["dsaSection"], where: { active: true, dsaSection: { not: null } }, _count: true }),
  ]);
  const dsaTotal = dsaCounts.reduce((a, c) => a + c._count, 0);
  return (
    <>
      <PageHeader kicker="Content" title="Subjects" subtitle="Subject question banks with their own scoring, separate from the IQ score." />
      <div className="grid gap-6 xl:grid-cols-[1fr_420px]">
        <div className="space-y-3">
          {subjects.length === 0 && <Empty title="No subjects yet" body="Subjects you create, such as Java, appear here. Add one with the form." />}
          {subjects.map((s) => (
            <Card key={s.id} title={<span className="flex flex-wrap items-center gap-2"><Link href={`/console/subjects/${s.id}`} className="hover:underline">{s.name}</Link>{s.active ? <Badge tone="green">active</Badge> : <Badge tone="red">inactive</Badge>}</span>} action={<ActionButton className="btn-outline btn-sm" action={toggleSubject.bind(null, s.id)}>{s.active ? "Deactivate" : "Activate"}</ActionButton>}>
              <p className="text-sm text-ink-600">+{s.marksCorrect} correct · −{s.marksWrong} wrong · pass {s.passPercent === null ? "not set" : `${s.passPercent}%`} · {s._count.questions} active question{s._count.questions === 1 ? "" : "s"}</p>
              <Link href={`/console/subjects/${s.id}`} className="mt-2 inline-block text-xs font-semibold text-brand-600">Edit →</Link>
            </Card>
          ))}
          <Card title={<span className="flex flex-wrap items-center gap-2"><Link href="/console/questions/dsa" className="hover:underline">DSA + LLD</Link><Badge tone="brand">DSA test</Badge></span>}>
            <p className="text-sm text-ink-600">{dsaTotal.toLocaleString()} active questions · {DSA_SECTIONS.map((x) => `${x.label} ${(dsaCounts.find((c) => c.dsaSection === x.key)?._count ?? 0).toLocaleString()}`).join(" · ")}</p>
            <p className="mt-1 text-xs text-ink-500">Used by DSA + LLD assessments; each section is scored on its own.</p>
            <Link href="/console/questions/dsa" className="mt-2 inline-block text-xs font-semibold text-brand-600">Open →</Link>
          </Card>
        </div>
        <Card title="New subject"><SubjectForm /></Card>
      </div>
    </>
  );
}
