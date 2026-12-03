import Link from "next/link";
import { prisma } from "@/lib/db";
import { collegeScope, requireRole } from "@/lib/auth";
import { sweepExpired, type AnswerMap } from "@/lib/engine/attempt";
import AutoRefresh from "@/components/AutoRefresh";
import { Badge, Bar, Empty, PageHeader, integrityTone } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function Monitor() {
  const u = await requireRole("SUPER_ADMIN", "HR", "COLLEGE_ADMIN");
  await sweepExpired();
  const scope = collegeScope(u);
  const live = await prisma.attempt.findMany({
    where: { status: "IN_PROGRESS", ...(scope ? { candidate: { collegeId: scope } } : {}) },
    orderBy: [{ integrityScore: "asc" }, { startedAt: "asc" }],
    include: { candidate: { select: { name: true, rollNumber: true, college: { select: { code: true } } } }, assessment: { select: { title: true } } },
  });
  const ids = live.map((l) => l.id);
  const [latestShots, latestFlags] = await Promise.all([
    ids.length ? prisma.proctorEvent.findMany({ where: { attemptId: { in: ids }, snapshot: { not: null } }, orderBy: { createdAt: "desc" }, distinct: ["attemptId"], select: { attemptId: true, snapshot: true, createdAt: true } }) : [],
    ids.length ? prisma.proctorEvent.findMany({ where: { attemptId: { in: ids }, severity: { in: ["MEDIUM", "HIGH"] } }, orderBy: { createdAt: "desc" }, distinct: ["attemptId"], select: { attemptId: true, type: true, createdAt: true } }) : [],
  ]);
  const shot = new Map(latestShots.map((s) => [s.attemptId, s]));
  const flag = new Map(latestFlags.map((s) => [s.attemptId, s]));
  const now = Date.now();
  return (
    <>
      <PageHeader kicker="Invigilation" title="Live monitor" subtitle="Candidates currently sitting an assessment. Sorted by integrity — lowest first." actions={<AutoRefresh seconds={10} />} />
      {live.length === 0 ? (
        <Empty title="Nobody is taking a test right now" body="Live sessions appear here with webcam snapshots, progress and integrity signals as soon as a candidate starts." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {live.map((a) => {
            const answered = Object.values((a.answers ?? {}) as AnswerMap).filter((x) => x.a).length;
            const total = (a.items as unknown[]).length;
            const left = Math.max(0, Math.round((a.deadlineAt.getTime() - now) / 60000));
            const stale = now - a.lastHeartbeatAt.getTime() > 60_000;
            const s = shot.get(a.id);
            const f = flag.get(a.id);
            return (
              <Link key={a.id} href={`/console/attempts/${a.id}`} className="card group overflow-hidden transition hover:shadow-lift">
                <div className="relative aspect-video bg-ink-900">
                  {s?.snapshot ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={s.snapshot} alt="" className="h-full w-full object-cover opacity-90" />
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs text-ink-400">No snapshot yet</div>
                  )}
                  <div className="absolute left-3 top-3 flex gap-2">
                    {stale ? <Badge tone="amber">connection lost</Badge> : <Badge tone="green">● live</Badge>}
                    <Badge tone="dark">{left} min left</Badge>
                  </div>
                  <div className="absolute right-3 top-3"><Badge tone={integrityTone(a.integrityScore)}>integrity {a.integrityScore}</Badge></div>
                </div>
                <div className="p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate font-semibold group-hover:text-brand-600">{a.candidate.name}</div>
                      <div className="truncate text-xs text-ink-400">{a.candidate.college?.code} · {a.candidate.rollNumber} · {a.assessment.title}</div>
                    </div>
                    <div className="text-right text-xs tabular-nums text-ink-500">{answered}/{total}</div>
                  </div>
                  <div className="mt-3"><Bar value={(answered / total) * 100} tone="brand" /></div>
                  <div className="mt-3 min-h-[1rem] text-xs text-ink-500">
                    {f ? <span className="text-rose-600">Last flag: {f.type.replace(/_/g, " ").toLowerCase()} · {Math.round((now - f.createdAt.getTime()) / 60000)} min ago</span> : "No violations"} · {a.violationCount} counted
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
