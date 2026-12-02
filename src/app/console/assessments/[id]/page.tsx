import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { collegeScope, requireRole } from "@/lib/auth";
import { rankings, windowState } from "@/lib/engine/attempt";
import { parseProctoring } from "@/lib/engine/config";
import { CATEGORY_LABEL, type Category } from "@/lib/bank/types";
import { toIstInput } from "@/lib/time";
import AssessmentForm from "@/components/AssessmentForm";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import { Badge, Card, Empty, PageHeader, Stat, Tabs, fmtDate, integrityTone, statusTone } from "@/components/ui";
import { addAssignment, removeAssignment, setAssessmentFlag } from "../../actions";

export const dynamic = "force-dynamic";

export default async function AssessmentDetail({ params, searchParams }: { params: { id: string }; searchParams: { tab?: string; dept?: string } }) {
  const u = await requireRole("SUPER_ADMIN", "COLLEGE_ADMIN");
  const scope = collegeScope(u);
  const a = await prisma.assessment.findUnique({
    where: { id: params.id },
    include: { assignments: { include: { college: { select: { name: true, code: true, departments: true, batches: true } } }, orderBy: { createdAt: "asc" } }, college: true, createdBy: { select: { name: true } } },
  });
  if (!a) notFound();
  if (scope && a.collegeId !== scope && !a.assignments.some((x) => x.collegeId === scope)) notFound();
  const canEdit = u.role === "SUPER_ADMIN" || a.collegeId === scope;
  const tab = searchParams.tab ?? "overview";
  const base = `/console/assessments/${a.id}`;
  const w = windowState(a);
  const proctoring = parseProctoring(a.proctoring);
  const attemptsCount = await prisma.attempt.count({ where: { assessmentId: a.id, ...(scope ? { candidate: { collegeId: scope } } : {}) } });

  return (
    <>
      <PageHeader
        kicker={a.college ? `${a.college.code} assessment` : "Platform assessment"}
        title={a.title}
        subtitle={<>{a.description || "No description."} <span className="text-ink-400">Created by {a.createdBy.name}.</span></>}
        actions={
          canEdit ? (
            <>
              <ActionButton className={a.published ? "btn-outline" : "btn-primary"} action={setAssessmentFlag.bind(null, a.id, "published", !a.published)} confirm={a.published ? "Unpublish? Candidates will no longer see this assessment." : "Publish to assigned candidates?"}>
                {a.published ? "Unpublish" : "Publish to candidates"}
              </ActionButton>
              <ActionButton className={a.resultsPublished ? "btn-outline" : "btn-dark"} action={setAssessmentFlag.bind(null, a.id, "resultsPublished", !a.resultsPublished)} confirm={a.resultsPublished ? "Withhold results from candidates?" : "Publish results to candidates?"}>
                {a.resultsPublished ? "Withhold results" : "Publish results"}
              </ActionButton>
              <ActionButton className="btn-ghost" action={setAssessmentFlag.bind(null, a.id, "archived", !a.archived)} confirm={a.archived ? "Restore this assessment?" : "Archive this assessment?"}>
                {a.archived ? "Restore" : "Archive"}
              </ActionButton>
            </>
          ) : (
            <Badge tone="dark">Read-only · platform assessment</Badge>
          )
        }
      />
      <Tabs
        active={{ overview: "Overview", settings: "Settings", assignments: "Assignments", results: "Results & Rankings" }[tab] ?? "Overview"}
        items={[
          { href: base, label: "Overview" },
          ...(canEdit ? [{ href: `${base}?tab=settings`, label: "Settings" }] : []),
          { href: `${base}?tab=assignments`, label: "Assignments" },
          { href: `${base}?tab=results`, label: "Results & Rankings" },
        ]}
      />

      {tab === "overview" && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="Status" value={<span className="text-2xl">{a.published ? w : "draft"}</span>} hint={`${fmtDate(a.startsAt)} → ${fmtDate(a.endsAt)}`} />
            <Stat label="Format" value={`${a.questionCount} Q`} hint={`${a.durationMinutes} minutes · negative marking ${a.negativeMarking}`} tone="ink" />
            <Stat label="Attempts" value={attemptsCount} tone="mint" hint={scope ? "from your college" : "all colleges"} />
            <Stat label="Results" value={<span className="text-2xl">{a.resultsPublished ? "Published" : "Withheld"}</span>} tone="amber" hint={a.certificateEnabled ? "Certificates enabled" : "No certificates"} />
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Paper blueprint">
              <ul className="space-y-2 text-sm">
                {Object.entries(a.categoryMix as Record<string, number>).map(([c, wgt]) => (
                  <li key={c} className="flex justify-between"><span>{CATEGORY_LABEL[c as Category]}</span><span className="tabular-nums text-ink-500">weight {wgt}</span></li>
                ))}
              </ul>
              <div className="mt-4 flex gap-2 text-xs">
                {Object.entries(a.difficultyMix as Record<string, number>).map(([d, p]) => (
                  <span key={d} className="rounded-lg bg-ink-50 px-2 py-1">L{d}: {p}%</span>
                ))}
              </div>
            </Card>
            <Card title="Proctoring configuration">
              <div className="flex flex-wrap gap-2">
                {proctoring.webcam && <Badge tone="brand">Webcam</Badge>}
                {proctoring.microphone && <Badge tone="brand">Microphone</Badge>}
                {proctoring.fullscreen && <Badge tone="brand">Full-screen</Badge>}
                {proctoring.identityCheck && <Badge tone="brand">Identity photo</Badge>}
                {proctoring.blockCopyPaste && <Badge tone="brand">Copy/paste blocked</Badge>}
              </div>
              <p className="mt-4 text-sm text-ink-500">Snapshots every {proctoring.snapshotIntervalSec || "—"}s · auto-terminate at {proctoring.maxViolations || "∞"} violations · noise sensitivity {proctoring.noiseSensitivity}/5</p>
              {a.instructions && <p className="mt-4 whitespace-pre-wrap rounded-xl bg-ink-50 p-3 text-sm text-ink-600">{a.instructions}</p>}
            </Card>
          </div>
        </div>
      )}

      {tab === "settings" && canEdit && (
        <Card>
          <AssessmentForm
            locked={attemptsCount > 0}
            v={{
              id: a.id,
              title: a.title,
              description: a.description,
              instructions: a.instructions,
              durationMinutes: a.durationMinutes,
              questionCount: a.questionCount,
              negativeMarking: a.negativeMarking,
              categoryMix: a.categoryMix as Record<string, number>,
              difficultyMix: a.difficultyMix as Record<string, number>,
              startsAt: toIstInput(a.startsAt),
              endsAt: toIstInput(a.endsAt),
              certificateEnabled: a.certificateEnabled,
              showReview: a.showReview,
              proctoring,
            }}
          />
        </Card>
      )}

      {tab === "assignments" && <Assignments a={a} scope={scope} isSuper={u.role === "SUPER_ADMIN"} />}
      {tab === "results" && <Results assessmentId={a.id} scope={scope} negative={a.negativeMarking} dept={searchParams.dept} />}
    </>
  );
}

async function Assignments({ a, scope, isSuper }: { a: { id: string; assignments: { id: string; collegeId: string; department: string; batch: string; college: { name: string; code: string; departments: string[]; batches: string[] } }[] }; scope?: string; isSuper: boolean }) {
  const colleges = isSuper ? await prisma.college.findMany({ where: { active: true }, orderBy: { name: "asc" } }) : await prisma.college.findMany({ where: { id: scope } });
  const visible = a.assignments.filter((x) => !scope || x.collegeId === scope);
  const depts = Array.from(new Set(colleges.flatMap((c) => c.departments)));
  const batches = Array.from(new Set(colleges.flatMap((c) => c.batches)));
  return (
    <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
      <Card title="Who can take this assessment" pad={false}>
        {visible.length === 0 ? (
          <div className="p-5"><Empty title="Not assigned yet" body="Add a college (and optionally a department or batch) to make it visible to candidates once published." /></div>
        ) : (
          <table className="table">
            <thead><tr><th>College</th><th>Department</th><th>Batch</th><th /></tr></thead>
            <tbody>
              {visible.map((x) => (
                <tr key={x.id}>
                  <td className="font-semibold">{x.college.name} <span className="text-xs text-ink-400">{x.college.code}</span></td>
                  <td>{x.department || <span className="text-ink-400">All</span>}</td>
                  <td>{x.batch || <span className="text-ink-400">All</span>}</td>
                  <td className="text-right"><ActionButton className="btn-ghost btn-sm text-rose-600" action={removeAssignment.bind(null, x.id)} confirm="Remove this assignment?">Remove</ActionButton></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <Card title="Add assignment">
        <ActionForm action={addAssignment} className="space-y-4">
          <input type="hidden" name="assessmentId" value={a.id} />
          {isSuper && (
            <div>
              <label className="label">College</label>
              <select name="collegeId" className="input" required>
                {colleges.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}
              </select>
            </div>
          )}
          <div>
            <label className="label">Department</label>
            <select name="department" className="input"><option value="">All departments</option>{depts.map((d) => <option key={d}>{d}</option>)}</select>
          </div>
          <div>
            <label className="label">Batch</label>
            <select name="batch" className="input"><option value="">All batches</option>{batches.map((b) => <option key={b}>{b}</option>)}</select>
          </div>
          {!isSuper && <p className="text-xs text-ink-500">Targeting a department or batch replaces your college-wide assignment so only those groups see it.</p>}
          <Submit>Add assignment</Submit>
        </ActionForm>
      </Card>
    </div>
  );
}

async function Results({ assessmentId, scope, negative, dept }: { assessmentId: string; scope?: string; negative: number; dept?: string }) {
  const rows = (await rankings(assessmentId, scope)).filter((r) => !dept || r.candidate.department === dept);
  const others = await prisma.attempt.findMany({ where: { assessmentId, status: { in: ["IN_PROGRESS", "TERMINATED", "INVALIDATED"] }, ...(scope ? { candidate: { collegeId: scope } } : {}) }, include: { candidate: { select: { name: true, college: { select: { code: true } } } } } });
  const depts = Array.from(new Set(rows.map((r) => r.candidate.department).filter(Boolean))) as string[];
  const exportHref = `/api/export/assessment/${assessmentId}${dept ? `?dept=${encodeURIComponent(dept)}` : ""}`;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <Link href={`?tab=results`} className={!dept ? "btn-dark btn-sm" : "btn-outline btn-sm"}>All departments</Link>
          {depts.map((d) => <Link key={d} href={`?tab=results&dept=${encodeURIComponent(d)}`} className={dept === d ? "btn-dark btn-sm" : "btn-outline btn-sm"}>{d}</Link>)}
        </div>
        <a href={exportHref} className="btn-primary btn-sm">Export CSV</a>
      </div>
      <Card pad={false}>
        {rows.length === 0 ? (
          <div className="p-5"><Empty title="No scored attempts yet" /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>Rank</th><th>Candidate</th><th>College</th><th>Dept · Batch</th><th className="text-right">Correct</th>{negative > 0 && <th className="text-right">Raw score</th>}<th className="text-right">IQ</th><th className="text-right">Cohort %ile</th><th>Integrity</th><th /></tr></thead>
              <tbody>
                {rows.map((r) => {
                  const total = (r.items as unknown[]).length;
                  const wrong = Object.values((r.answers ?? {}) as Record<string, { a: string | null }>).filter((x) => x.a).length - (r.correctCount ?? 0);
                  return (
                    <tr key={r.id}>
                      <td className="font-display text-lg font-semibold">{r.rank}</td>
                      <td><div className="font-semibold">{r.candidate.name}</div><div className="text-xs text-ink-400">{r.candidate.rollNumber ?? r.candidate.email}</div></td>
                      <td>{r.candidate.college?.code}</td>
                      <td className="text-xs text-ink-500">{r.candidate.department ?? "—"} · {r.candidate.batch ?? "—"}</td>
                      <td className="text-right tabular-nums">{r.correctCount}/{total}</td>
                      {negative > 0 && <td className="text-right tabular-nums">{((r.correctCount ?? 0) - negative * wrong).toFixed(2)}</td>}
                      <td className="text-right font-display text-lg font-semibold tabular-nums">{r.iq}</td>
                      <td className="text-right tabular-nums">{r.cohortPercentile}</td>
                      <td><Badge tone={integrityTone(r.integrityScore)}>{r.integrityScore}</Badge></td>
                      <td className="text-right"><Link href={`/console/attempts/${r.id}`} className="text-xs font-semibold text-brand-600">Review →</Link></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {others.length > 0 && (
        <Card title="Unranked attempts">
          <ul className="divide-y divide-ink-100 text-sm">
            {others.map((o) => (
              <li key={o.id} className="flex items-center justify-between py-2">
                <span>{o.candidate.name} <span className="text-ink-400">· {o.candidate.college?.code}</span></span>
                <span className="flex items-center gap-3"><Badge tone={statusTone(o.status)}>{o.status.replace("_", " ").toLowerCase()}</Badge><Link href={`/console/attempts/${o.id}`} className="text-xs font-semibold text-brand-600">Review →</Link></span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
