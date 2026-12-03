import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { collegeScope, requireRole } from "@/lib/auth";
import { CONSOLE_ROLES, isHiringAdmin, isTeamRole, TEAM_ROLES } from "@/lib/access";
import { isTeamMember } from "@/lib/access-server";
import { rankings, windowState } from "@/lib/engine/attempt";
import { activeSubjectsForForm, type AttemptItem } from "@/lib/engine/select";
import type { SubjectScores } from "@/lib/engine/subjects";
import { questionBreakdown } from "@/lib/subjects";
import { parseProctoring } from "@/lib/engine/config";
import { CATEGORY_LABEL, type Category } from "@/lib/bank/types";
import { toIstInput } from "@/lib/time";
import AssessmentForm from "@/components/AssessmentForm";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import { Badge, Card, Empty, PageHeader, Stat, Tabs, fmtDate, integrityTone, statusTone } from "@/components/ui";
import { addAssignment, removeAssignment, setAssessmentFlag } from "../../actions";
import { addTeamMemberForm, removeTeamMember } from "../../people-actions";

export const dynamic = "force-dynamic";

export default async function AssessmentDetail({ params, searchParams }: { params: { id: string }; searchParams: { tab?: string; dept?: string; sort?: string } }) {
  const u = await requireRole(...CONSOLE_ROLES);
  // Team roles: membership or 404, then the read-only results only. They never reach collegeScope (unscoped for them).
  if (isTeamRole(u)) {
    if (!(await isTeamMember(u.id, params.id))) notFound();
    const t = await prisma.assessment.findUnique({ where: { id: params.id }, select: { id: true, title: true, description: true, negativeMarking: true, startsAt: true, endsAt: true } });
    if (!t) notFound();
    return (
      <>
        <PageHeader kicker="Team assessment" title={t.title} subtitle={<>{t.description || "No description."} <span className="text-ink-400">{fmtDate(t.startsAt)} → {fmtDate(t.endsAt)}</span></>} actions={<Badge tone="dark">Read-only</Badge>} />
        <Results assessmentId={t.id} negative={t.negativeMarking} dept={searchParams.dept} sort={searchParams.sort} readOnly />
      </>
    );
  }
  const scope = collegeScope(u);
  const a = await prisma.assessment.findUnique({
    where: { id: params.id },
    include: { assignments: { include: { college: { select: { name: true, code: true, departments: true, batches: true } } }, orderBy: { createdAt: "asc" } }, college: true, createdBy: { select: { name: true } } },
  });
  if (!a) notFound();
  if (scope && a.collegeId !== scope && !a.assignments.some((x) => x.collegeId === scope)) notFound();
  const canEdit = isHiringAdmin(u) || a.collegeId === scope;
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
        active={{ overview: "Overview", settings: "Settings", assignments: "Assignments", results: "Results & Rankings", ...(isHiringAdmin(u) ? { team: "Team" } : {}) }[tab] ?? "Overview"}
        items={[
          { href: base, label: "Overview" },
          ...(canEdit ? [{ href: `${base}?tab=settings`, label: "Settings" }] : []),
          { href: `${base}?tab=assignments`, label: "Assignments" },
          { href: `${base}?tab=results`, label: "Results & Rankings" },
          ...(isHiringAdmin(u) ? [{ href: `${base}?tab=team`, label: "Team" }] : []),
        ]}
      />

      {tab === "overview" && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="Status" value={<span className="text-2xl">{a.published ? w : "draft"}</span>} hint={`${fmtDate(a.startsAt)} → ${fmtDate(a.endsAt)}`} />
            <Stat label="Format" value={`${questionBreakdown(a.questionCount, a.subjectMix)} Q`} hint={`${a.durationMinutes} minutes · negative marking ${a.negativeMarking}`} tone="ink" />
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
            subjects={await activeSubjectsForForm(Object.keys((a.subjectMix ?? {}) as object))}
            v={{
              subjectMix: (a.subjectMix ?? {}) as Record<string, number>,
              iqWeight: a.iqWeight,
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

      {tab === "assignments" && <Assignments a={a} scope={scope} isSuper={isHiringAdmin(u)} />}
      {tab === "results" && <Results assessmentId={a.id} scope={scope} negative={a.negativeMarking} dept={searchParams.dept} sort={searchParams.sort} />}
      {tab === "team" && isHiringAdmin(u) && <Team assessmentId={a.id} />}
    </>
  );
}

async function Team({ assessmentId }: { assessmentId: string }) {
  const [members, eligible] = await Promise.all([
    prisma.assessmentMember.findMany({ where: { assessmentId }, orderBy: { createdAt: "asc" }, include: { user: { select: { id: true, name: true, email: true, role: true } } } }),
    prisma.user.findMany({ where: { active: true, role: { in: [...TEAM_ROLES] }, teamMemberships: { none: { assessmentId } } }, orderBy: { name: "asc" }, select: { id: true, name: true, email: true, role: true } }),
  ]);
  const roleLabel = (r: string) => (r === "INTERVIEWER" ? "Interviewer" : r === "VIEWER" ? "Viewer" : r);
  return (
    <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
      <Card title="Assessment team" pad={false}>
        {members.length === 0 ? (
          <div className="p-5"><Empty title="No team members yet" body="Interviewers and Viewers on the team get a read-only view of this assessment's results." /></div>
        ) : (
          <table className="table">
            <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Added</th><th /></tr></thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.id}>
                  <td className="font-semibold">{m.user.name}</td>
                  <td className="text-xs text-ink-500">{m.user.email ?? "—"}</td>
                  <td><Badge>{roleLabel(m.user.role)}</Badge></td>
                  <td className="text-xs text-ink-500">{fmtDate(m.createdAt, false)}</td>
                  <td className="text-right"><ActionButton className="btn-ghost btn-sm text-rose-600" action={removeTeamMember.bind(null, assessmentId, m.user.id)} confirm={`Remove ${m.user.name} from this team?`}>Remove</ActionButton></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <Card title="Add to team">
        {eligible.length === 0 ? (
          <p className="text-sm text-ink-500">No active Interviewers or Viewers left to add.</p>
        ) : (
          <ActionForm action={addTeamMemberForm} className="space-y-4">
            <input type="hidden" name="assessmentId" value={assessmentId} />
            <div>
              <label className="label" htmlFor="team-user">Person</label>
              <select id="team-user" name="userId" className="input" required>
                {eligible.map((p) => <option key={p.id} value={p.id}>{p.name} ({roleLabel(p.role)}{p.email ? ` · ${p.email}` : ""})</option>)}
              </select>
            </div>
            <Submit>Add to team</Submit>
          </ActionForm>
        )}
      </Card>
    </div>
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

async function Results({ assessmentId, scope, negative, dept, sort, readOnly = false }: { assessmentId: string; scope?: string; negative: number; dept?: string; sort?: string; readOnly?: boolean }) {
  const rows = (await rankings(assessmentId, scope)).filter((r) => !dept || r.candidate.department === dept);
  // Subject columns: names and scores only, never question text (BR-008).
  const asm = await prisma.assessment.findUnique({ where: { id: assessmentId }, select: { subjectMix: true, questionCount: true } });
  const mixKeys = Object.keys((asm?.subjectMix ?? {}) as object);
  const subjects = await prisma.subject.findMany({ where: { id: { in: mixKeys } }, select: { id: true, name: true }, orderBy: { name: "asc" } });
  const hasIq = (asm?.questionCount ?? 0) > 0;
  // Sorting only reorders rows; the Rank column stays the combined rank. Unknown values fall back to overall.
  const sortKey = (sort === "iq" && hasIq) || subjects.some((s) => s.id === sort) ? sort! : "overall";
  if (sortKey !== "overall") {
    const val = (r: (typeof rows)[number]) => (sortKey === "iq" ? r.iq : ((r.subjectScores ?? {}) as Partial<SubjectScores>)[sortKey]?.percent) ?? -1;
    rows.sort((x, y) => val(y) - val(x));
  }
  const q = (p: Record<string, string | undefined>) => `?${new URLSearchParams(Object.entries({ tab: "results", dept, sort: sortKey === "overall" ? undefined : sortKey, ...p }).filter((e): e is [string, string] => !!e[1]))}`;
  const iqIds = (r: (typeof rows)[number]) => (r.items as unknown as AttemptItem[]).filter((i) => !i.s).map((i) => i.q);
  const others = await prisma.attempt.findMany({ where: { assessmentId, status: { in: ["IN_PROGRESS", "TERMINATED", "INVALIDATED"] }, ...(scope ? { candidate: { collegeId: scope } } : {}) }, include: { candidate: { select: { id: true, name: true, college: { select: { code: true } } } } } });
  const depts = Array.from(new Set(rows.map((r) => r.candidate.department).filter(Boolean))) as string[];
  const exportHref = `/api/export/assessment/${assessmentId}${dept ? `?dept=${encodeURIComponent(dept)}` : ""}`;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <Link href={q({ dept: undefined })} className={!dept ? "btn-dark btn-sm" : "btn-outline btn-sm"}>All departments</Link>
          {depts.map((d) => <Link key={d} href={q({ dept: d })} className={dept === d ? "btn-dark btn-sm" : "btn-outline btn-sm"}>{d}</Link>)}
        </div>
        {subjects.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-500">
            Sort by
            <Link href={q({ sort: undefined })} className={sortKey === "overall" ? "btn-dark btn-sm" : "btn-outline btn-sm"}>Overall</Link>
            {hasIq && <Link href={q({ sort: "iq" })} className={sortKey === "iq" ? "btn-dark btn-sm" : "btn-outline btn-sm"}>IQ</Link>}
            {subjects.map((s) => <Link key={s.id} href={q({ sort: s.id })} className={sortKey === s.id ? "btn-dark btn-sm" : "btn-outline btn-sm"}>{s.name}</Link>)}
          </div>
        )}
        {!readOnly && <a href={exportHref} className="btn-primary btn-sm">Export CSV</a>}
      </div>
      <Card pad={false}>
        {rows.length === 0 ? (
          <div className="p-5"><Empty title="No scored attempts yet" /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>Rank</th><th>Candidate</th><th>College</th><th>Dept · Batch</th><th className="text-right">Correct</th>{negative > 0 && <th className="text-right">Raw score</th>}<th className="text-right">IQ</th>{subjects.map((s) => <th key={s.id} className="text-right">{s.name}</th>)}{subjects.length > 0 && <th className="text-right">Overall</th>}<th className="text-right">Cohort %ile</th><th>Integrity</th><th /></tr></thead>
              <tbody>
                {rows.map((r) => {
                  const ids = iqIds(r);
                  const total = ids.length;
                  const ans = (r.answers ?? {}) as Record<string, { a: string | null }>;
                  const wrong = ids.filter((q) => ans[q]?.a).length - (r.correctCount ?? 0); // negative marking is IQ-only (FR-030)
                  const ss = (r.subjectScores ?? {}) as Partial<SubjectScores>;
                  return (
                    <tr key={r.id}>
                      <td className="font-display text-lg font-semibold">{r.rank}</td>
                      <td><Link href={`/console/candidates/${r.candidate.id}`} className="font-semibold hover:underline">{r.candidate.name}</Link><div className="text-xs text-ink-400">{readOnly ? r.candidate.rollNumber : (r.candidate.rollNumber ?? r.candidate.email)}</div></td>
                      <td>{r.candidate.college?.code}</td>
                      <td className="text-xs text-ink-500">{r.candidate.department ?? "—"} · {r.candidate.batch ?? "—"}</td>
                      <td className="text-right tabular-nums">{r.correctCount}/{total}</td>
                      {negative > 0 && <td className="text-right tabular-nums">{total ? ((r.correctCount ?? 0) - negative * wrong).toFixed(2) : "—"}</td>}
                      <td className="text-right font-display text-lg font-semibold tabular-nums">{r.iq ?? "—"}</td>
                      {subjects.map((s) => {
                        const v = ss[s.id];
                        return <td key={s.id} className="text-right tabular-nums">{v ? <>{v.score}/{v.max} · {Math.round(v.percent)}%{v.passed !== null && <Badge className="ml-1" tone={v.passed ? "green" : "red"}>{v.passed ? "pass" : "fail"}</Badge>}</> : "—"}</td>;
                      })}
                      {subjects.length > 0 && <td className="text-right tabular-nums">{r.combined ?? "—"}</td>}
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
                <span><Link href={`/console/candidates/${o.candidate.id}`} className="hover:underline">{o.candidate.name}</Link> <span className="text-ink-400">· {o.candidate.college?.code}</span></span>
                <span className="flex items-center gap-3"><Badge tone={statusTone(o.status)}>{o.status.replace("_", " ").toLowerCase()}</Badge><Link href={`/console/attempts/${o.id}`} className="text-xs font-semibold text-brand-600">Review →</Link></span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
