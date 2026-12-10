import Link from "next/link";
import { notFound } from "next/navigation";
import { collegeScope, requireRole } from "@/lib/auth";
import { isHiringAdmin, isId } from "@/lib/access";
import { getBaseUrl } from "@/lib/settings";
import { Card, PageHeader } from "@/components/ui";
import { loadBoard } from "@/lib/drives-server";
import { RoundDecisions, RoundShareLink } from "@/components/RoundDecisions";

export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = { IN_PROGRESS: "In progress", SUBMITTED: "Finished", AUTO_SUBMITTED: "Finished (auto)", TERMINATED: "Terminated", EXPIRED: "Expired" };

/** hiring-drives Parts 2-3: one round's students, scores and decisions; HR decides, College Admins read. */
export default async function RoundPage({ params }: { params: { id: string; roundId: string } }) {
  const u = await requireRole("SUPER_ADMIN", "HR", "COLLEGE_ADMIN");
  if (!isId(params.id) || !isId(params.roundId)) notFound();
  const scope = collegeScope(u);
  const hr = isHiringAdmin(u);
  const b = await loadBoard(params.id, scope);
  const i = b?.rounds.findIndex((r) => r.id === params.roundId) ?? -1;
  if (!b || i < 0) notFound();
  const r = b.rounds[i];
  const rows = b.students
    .filter((s) => s.cells[i].admitted)
    .map((s) => {
      const c = s.cells[i];
      return { userId: s.userId, name: s.name, rollNumber: s.rollNumber, collegeName: s.collegeName, score: c.score ?? null, percentile: c.percentile ?? null, status: c.status ? STATUS[c.status] ?? c.status : "Not started", decision: c.decision ?? null, note: c.note ?? "", changed: !!c.changed };
    })
    .sort((a, b2) => (b2.score ?? -1) - (a.score ?? -1) || a.name.localeCompare(b2.name));
  const cleared = rows.filter((x) => x.decision === "SHORTLISTED" || x.decision === "PASS").length;
  return (
    <>
      <PageHeader
        kicker={<Link href={`/console/drives/${b.drive.id}`} className="hover:underline">{b.drive.title}</Link>}
        title={`Round ${r.order}: ${r.title}`}
        subtitle={`${r.kind === "INTERVIEW" ? "Interview · Pass / Fail" : `Test: ${r.assessment?.title ?? "removed"}`} · ${rows.length} in round · ${cleared} ${r.kind === "TEST" ? "shortlisted" : "passed"}`}
      />
      <div className={hr ? "grid gap-6 xl:grid-cols-[1fr_320px]" : ""}>
        <Card pad={false}>
          {rows.length === 0 ? <p className="p-5 text-sm text-ink-500">{i === 0 ? `No students yet. Students of the drive's colleges with the ${b.drive.role.name} role join this round.` : "No one has been moved on from the previous round yet."}</p>
            : <RoundDecisions roundId={r.id} kind={r.kind} rows={rows} canEdit={hr} />}
        </Card>
        {hr && (
          <Card title="Share the list">
            <p className="mb-3 text-sm text-ink-500">A read-only page with the {r.kind === "TEST" ? "shortlisted" : "passed"} students: name, college and roll number. No sign-in needed.</p>
            <RoundShareLink roundId={r.id} token={r.shareToken} origin={await getBaseUrl()} />
          </Card>
        )}
      </div>
    </>
  );
}
