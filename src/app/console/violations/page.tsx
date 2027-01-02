import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { attemptsIn } from "@/lib/drive-access";
import { sightOf } from "@/lib/sight";
import { Badge, Card, Empty, PageHeader, fmtDate, integrityTone, statusTone } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function Violations({ searchParams }: { searchParams: { all?: string } }) {
  const u = await requireAccess("TESTS", "SEE", "SUPER_ADMIN", "HR", "COLLEGE_ADMIN");
  const onlyPending = searchParams.all !== "1";
  const attempts = await prisma.attempt.findMany({
    where: {
      ...(await attemptsIn(sightOf(u))),
      events: { some: { severity: { in: ["MEDIUM", "HIGH"] }, ...(onlyPending ? { reviewStatus: "PENDING" } : {}) } },
    },
    orderBy: { integrityScore: "asc" },
    take: 200,
    include: {
      candidate: { select: { name: true, college: { select: { code: true } } } },
      assessment: { select: { title: true } },
      events: { where: { severity: { in: ["MEDIUM", "HIGH"] } }, select: { type: true, severity: true, reviewStatus: true, createdAt: true } },
    },
  });
  return (
    <>
      <PageHeader
        kicker="Integrity"
        title="Proctoring review"
        subtitle="Attempts with medium or high flags. Open one to see snapshots, confirm or dismiss flags, and invalidate the result if needed."
        actions={<Link className="btn-outline" href={onlyPending ? "?all=1" : "?"}>{onlyPending ? "Show reviewed too" : "Show pending only"}</Link>}
      />
      {attempts.length === 0 ? (
        <Empty title="Nothing to review" body="Attempts with medium or high flags appear here as candidates take tests." />
      ) : (
        <Card pad={false}>
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>Candidate</th><th>Assessment</th><th>Flags</th><th>Pending</th><th>Integrity</th><th>Status</th><th>Last flag</th><th /></tr></thead>
              <tbody>
                {attempts.map((a) => {
                  const types: Record<string, number> = {};
                  for (const e of a.events) types[e.type] = (types[e.type] ?? 0) + 1;
                  const pending = a.events.filter((e) => e.reviewStatus === "PENDING").length;
                  const high = a.events.some((e) => e.severity === "HIGH");
                  return (
                    <tr key={a.id}>
                      <td className="font-semibold">{a.candidate.name}<div className="text-xs font-normal text-ink-400">{a.candidate.college?.code}</div></td>
                      <td className="max-w-[220px] truncate text-xs text-ink-500">{a.assessment.title}</td>
                      <td><div className="flex max-w-xs flex-wrap gap-1">{Object.entries(types).map(([t, n]) => <Badge key={t} tone={high ? "red" : "amber"}>{t.replace(/_/g, " ").toLowerCase()} ×{n}</Badge>)}</div></td>
                      <td className="tabular-nums">{pending}</td>
                      <td><Badge tone={integrityTone(a.integrityScore)}>{a.integrityScore}</Badge></td>
                      <td><Badge tone={statusTone(a.status)}>{a.status.replace("_", " ").toLowerCase()}</Badge></td>
                      <td className="text-xs text-ink-500">{fmtDate(a.events.at(-1)?.createdAt)}</td>
                      <td className="text-right"><Link href={`/console/attempts/${a.id}`} className="btn-outline btn-sm">Review</Link></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
