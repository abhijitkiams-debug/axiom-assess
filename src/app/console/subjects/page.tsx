import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { isHiringAdmin } from "@/lib/access";
import SubjectForm from "@/components/SubjectForm";
import { ActionButton } from "@/components/forms";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";
import { toggleSubject } from "../actions";

export const dynamic = "force-dynamic";

export default async function Subjects() {
  const u = await requireRole("SUPER_ADMIN", "HR", "COLLEGE_ADMIN");
  if (!isHiringAdmin(u)) notFound(); // BR-008
  const subjects = await prisma.subject.findMany({
    orderBy: { name: "asc" },
    include: { _count: { select: { questions: { where: { active: true } } } } },
  });
  return (
    <>
      <PageHeader kicker="Content" title="Subjects" subtitle="Subject question banks with their own scoring, separate from the IQ score." />
      <div className="grid gap-6 xl:grid-cols-[1fr_420px]">
        {subjects.length === 0 ? <Empty title="No subjects yet" body="Create one, such as Java, to get started." /> : (
          <div className="space-y-3">
            {subjects.map((s) => (
              <Card key={s.id} title={<span className="flex flex-wrap items-center gap-2"><Link href={`/console/subjects/${s.id}`} className="hover:underline">{s.name}</Link>{s.active ? <Badge tone="green">active</Badge> : <Badge tone="red">inactive</Badge>}</span>} action={<ActionButton className="btn-outline btn-sm" action={toggleSubject.bind(null, s.id)}>{s.active ? "Deactivate" : "Activate"}</ActionButton>}>
                <p className="text-sm text-ink-600">+{s.marksCorrect} correct · −{s.marksWrong} wrong · pass {s.passPercent === null ? "not set" : `${s.passPercent}%`} · {s._count.questions} active question{s._count.questions === 1 ? "" : "s"}</p>
                <Link href={`/console/subjects/${s.id}`} className="mt-2 inline-block text-xs font-semibold text-brand-600">Edit →</Link>
              </Card>
            ))}
          </div>
        )}
        <Card title="New subject"><SubjectForm /></Card>
      </div>
    </>
  );
}
