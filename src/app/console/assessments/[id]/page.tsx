import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { CONSOLE_ROLES, isHiringAdmin, isSuperAdmin, isTeamRole, manages, TEAM_ROLES } from "@/lib/access";
import { isTeamMember } from "@/lib/access-server";
import { attemptsIn } from "@/lib/drive-access";
import { tick } from "@/lib/modules";
import { OF_TEST, ownCollege, peopleIn, sightOf, testsIn, whole, type Sight } from "@/lib/sight";
import { rankings, windowState } from "@/lib/engine/attempt";
import { activeSubjectsForForm, type AttemptItem } from "@/lib/engine/select";
import type { SubjectScores } from "@/lib/engine/subjects";
import { questionBreakdown } from "@/lib/subjects";
import { DSA_SECTION, DSA_POINTS, paperSections, resultSections } from "@/lib/engine/dsa";
import { parseProctoring } from "@/lib/engine/config";
import { CATEGORY_LABEL, type Category } from "@/lib/bank/types";
import { toIstInput } from "@/lib/time";
import AssessmentForm from "@/components/AssessmentForm";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import { Badge, Card, Empty, PageHeader, Stat, Tabs, fmtDate, integrityTone, statusTone } from "@/components/ui";
import { firstParam, mergeValues, NOT_SET, parseGroupFilter } from "@/lib/groups";
import { collegeGroups, groupOptions } from "@/lib/groups-server";
import { addAssessmentCandidate, deleteAssessment, removeAssessmentCandidate, removeAssignment, setAssessmentFlag } from "../../actions";
import DeleteForever from "@/components/DeleteForever";
import CopyLink from "@/components/CopyLink";
import { testLinkUrl } from "@/lib/test-link";
import { getBaseUrl } from "@/lib/settings";
import { RetestPanel, type RetestRow } from "@/components/RetestPanel";
import { notStartedWhere } from "@/lib/notify-server";
import { notifyTestOpen } from "../../notify-actions";
import NotifyButton from "@/components/NotifyButton";
import { addTeamMemberForm, removeTeamMember } from "../../people-actions";

export const dynamic = "force-dynamic";

export default async function AssessmentDetail({ params, searchParams: raw }: { params: { id: string }; searchParams: Record<string, string | string[] | undefined> }) {
  // Repeated params arrive as arrays; the first value wins (BR-005).
  const searchParams: Partial<Record<string, string>> = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, firstParam(v)]));
  const u = await requireAccess("TESTS", "SEE", ...CONSOLE_ROLES);
  // Team roles: membership or 404, then the read-only results only. sightOf doesn't hold them back.
  if (isTeamRole(u)) {
    if (!(await isTeamMember(u.id, params.id))) notFound();
    const t = await prisma.assessment.findUnique({ where: { id: params.id }, select: { id: true, title: true, description: true, negativeMarking: true, startsAt: true, endsAt: true } });
    if (!t) notFound();
    return (
      <>
        <PageHeader kicker="Team assessment" title={t.title} subtitle={<>{t.description || "No description."} <span className="text-ink-400">{fmtDate(t.startsAt)} → {fmtDate(t.endsAt)}</span></>} actions={<Badge tone="dark">Read-only</Badge>} />
        <Results assessmentId={t.id} negative={t.negativeMarking} college={searchParams.college} batch={searchParams.batch} dept={searchParams.dept} role={searchParams.role} sort={searchParams.sort} readOnly />
      </>
    );
  }
  const scope = sightOf(u);
  const a = await prisma.assessment.findFirst({
    where: { AND: [{ id: params.id }, testsIn(scope)] },
    include: { assignments: { include: { college: { select: { name: true, code: true } } }, orderBy: { createdAt: "asc" } }, college: true, createdBy: { select: { name: true } }, driveRounds: OF_TEST.driveRounds },
  });
  if (!a) notFound();
  const runs = manages(u, "TESTS") && whole(scope, a); // naming people, the team and the notice are not for an Organisation Admin
  const canEdit = runs || (u.role === "COLLEGE_ADMIN" && whole(scope, a));
  const tab = searchParams.tab ?? "overview";
  const base = `/console/assessments/${a.id}`;
  const w = windowState(a);
  const proctoring = parseProctoring(a.proctoring);
  const attemptsCount = await prisma.attempt.count({ where: { assessmentId: a.id, ...(await attemptsIn(scope)) } });
  const groupOptions = tab === "settings" && canEdit ? await collegeGroups(scope?.organisations ?? undefined) : [];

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
        active={{ overview: "Overview", settings: "Settings", assignments: "Assignments", results: "Results", ...(runs ? { team: "Team" } : {}) }[tab] ?? "Overview"}
        items={[
          { href: base, label: "Overview" },
          ...(canEdit ? [{ href: `${base}?tab=settings`, label: "Settings" }] : []),
          { href: `${base}?tab=assignments`, label: "Assignments" },
          { href: `${base}?tab=results`, label: "Results" },
          ...(runs ? [{ href: `${base}?tab=team`, label: "Team" }] : []),
        ]}
      />

      {tab === "overview" && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="Status" value={<span className="text-2xl">{a.published ? w : "draft"}</span>} hint={`${fmtDate(a.startsAt)} → ${fmtDate(a.endsAt)}`} />
            <Stat label="Format" value={`${questionBreakdown(a.questionCount, a.subjectMix)} Q`} hint={`${a.durationMinutes} minutes · negative marking ${a.negativeMarking}`} tone="ink" />
            <Stat label="Attempts" value={attemptsCount} tone="mint" hint={ownCollege(scope) ? "from your organisation" : scope ? "that you can open" : "all organisations"} />
            <Stat label="Results" value={<span className="text-2xl">{a.resultsPublished ? "Published" : "Withheld"}</span>} tone="amber" hint={a.certificateEnabled ? "Certificates enabled" : "No certificates"} />
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Paper blueprint">
              {a.kind === "DSA_LLD" ? (
                <ul className="space-y-2 text-sm">
                  {paperSections(a.dsaCount).map((x) => (
                    <li key={x.key} className="flex justify-between"><span>{DSA_SECTION[x.key].label}</span><span className="tabular-nums text-ink-500">{x.n} questions · {x.n * DSA_POINTS} points</span></li>
                  ))}
                  <li className="pt-2 text-xs text-ink-500">Each candidate gets one of three fixed variants. Total 100 points.</li>
                </ul>
              ) : (<>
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
              </>)}
            </Card>
            <Card title="Proctoring configuration">
              <div className="flex flex-wrap gap-2">
                {proctoring.webcam && <Badge tone="brand">Webcam</Badge>}
                {proctoring.microphone && <Badge tone="brand">Microphone</Badge>}
                {proctoring.fullscreen && <Badge tone="brand">Full screen</Badge>}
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
            groupOptions={groupOptions}
            collegeAdmin={u.role === "COLLEGE_ADMIN"}
            canAddCollege={isHiringAdmin(u)}
            v={{
              groups: {
                // Inactive colleges are not offered, so they are not kept either.
                colleges: [...new Set(a.assignments.map((x) => x.collegeId))].filter((c) => groupOptions.some((o) => o.id === c)),
                branches: mergeValues(a.assignments.map((x) => x.department)),
                batches: mergeValues(a.assignments.map((x) => x.batch)),
              },
              subjectMix: (a.subjectMix ?? {}) as Record<string, number>,
              iqWeight: a.iqWeight,
              kind: a.kind,
              dsaCount: a.dsaCount,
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

      {tab === "settings" && isSuperAdmin(u) && (
        <Card title="Delete assessment" className="mt-6">
          <DeleteForever action={deleteAssessment} id={a.id} expected={a.title}>
            Deletes this assessment and everything under it, for good: {attemptsCount} attempt{attemptsCount === 1 ? "" : "s"} with their results, certificates, proctoring flags and photos. Certificate links stop working. This can’t be undone.
          </DeleteForever>
        </Card>
      )}

      {tab === "assignments" && <Assignments a={a} scope={scope} canEdit={canEdit} origin={runs ? await getBaseUrl() : undefined} />}
      {tab === "assignments" && runs && <NamedCandidates assessmentId={a.id} dsa={a.kind === "DSA_LLD"} origin={await getBaseUrl()} scope={scope} />}
      {tab === "assignments" && runs && w === "open" && <NotifyTestCard assessmentId={a.id} />}
      {tab === "results" && <Results assessmentId={a.id} scope={scope} csv={tick(u, "DOWNLOADS")}negative={a.negativeMarking} college={searchParams.college} batch={searchParams.batch} dept={searchParams.dept} role={searchParams.role} sort={searchParams.sort} />}
      {tab === "results" && manages(u, "TESTS") && <RetestCard assessmentId={a.id} scope={scope} />}
      {tab === "team" && runs && <Team assessmentId={a.id} />}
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
          <p className="text-sm text-ink-500">Everyone active is already on the team. To add someone new, ask the Company Admin to create their account.</p>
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

/** origin is set only for whoever runs the test: they get a test link per college (test-link). */
function Assignments({ a, scope, canEdit, origin }: { a: { id: string; assignments: { id: string; collegeId: string; department: string; batch: string; college: { name: string; code: string } }[] }; scope: Sight; canEdit: boolean; origin?: string }) {
  const visible = a.assignments.filter((x) => !scope?.organisations || scope.organisations.includes(x.collegeId));
  const edit = canEdit ? <Link href={`/console/assessments/${a.id}?tab=settings`} className="btn-outline btn-sm">Edit groups</Link> : undefined;
  return (
    <Card title="Who can take this assessment" action={edit} pad={false}>
      {visible.length === 0 ? (
        <div className="p-5"><Empty title="Not assigned yet" body={canEdit ? "Choose organisations, branches and batches under Who takes this in Settings." : "Organisations, branches and batches appear here once HR assigns them."} /></div>
      ) : (
        <table className="table">
          <thead><tr><th>Organisation</th><th>Branch</th><th>Batch</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {visible.map((x) => (
              <tr key={x.id}>
                <td className="font-semibold">{x.college.name} <span className="text-xs text-ink-400">{x.college.code}</span></td>
                <td>{x.department || <span className="text-ink-400">All</span>}</td>
                <td>{x.batch || <span className="text-ink-400">All</span>}</td>
                <td className="text-right"><div className="flex items-start justify-end gap-2">{origin && <CopyLink url={testLinkUrl(origin, a.id, x.college.code)} />}{(canEdit || !scope?.me) && <ActionButton className="btn-ghost btn-sm text-rose-600" action={removeAssignment.bind(null, x.id)} confirm="Remove this assignment?">Remove</ActionButton>}</div></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

async function NamedCandidates({ assessmentId, dsa, origin, scope }: { assessmentId: string; dsa: boolean; origin: string; scope: Sight }) {
  const named = await prisma.assessmentCandidate.findMany({
    where: { assessmentId, ...(scope && { user: peopleIn(scope) }) },
    orderBy: { createdAt: "asc" },
    include: { user: { select: { id: true, name: true, loginId: true, email: true, dsaVariant: { select: { variant: true, source: true } }, attempts: { where: { assessmentId }, select: { id: true }, take: 1 } } } },
  });
  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-[1.3fr_1fr]">
      <Card title="Named candidates" pad={false} action={named.length ? <CopyLink url={testLinkUrl(origin, assessmentId)} /> : undefined}>
        {named.length === 0 ? (
          <div className="p-5"><Empty title="No one named yet" body="Add a candidate by login ID or email to give them this test, with or without an organisation." /></div>
        ) : (
          <table className="table">
            <thead><tr><th>Candidate</th>{dsa && <th>Variant</th>}<th>Added</th><th><span className="sr-only">Remove</span></th></tr></thead>
            <tbody>
              {named.map((n) => (
                <tr key={n.id}>
                  <td><Link href={`/console/candidates/${n.user.id}`} className="font-semibold hover:underline">{n.user.name}</Link><div className="text-xs text-ink-400">{n.user.loginId ?? n.user.email}</div></td>
                  {dsa && <td>{n.user.dsaVariant ? <>Test {n.user.dsaVariant.variant} <span className="text-xs text-ink-400">{n.user.dsaVariant.source === "HR" ? "set by HR" : "auto"}</span></> : <span className="text-ink-400">Set at first login</span>}</td>}
                  <td className="text-xs text-ink-500">{fmtDate(n.createdAt, false)}</td>
                  <td className="text-right">{n.user.attempts.length ? <span className="text-xs text-ink-400">Started</span> : <ActionButton className="btn-ghost btn-sm text-rose-600" action={removeAssessmentCandidate.bind(null, assessmentId, n.user.id)} confirm={`Remove ${n.user.name} from this test?`}>Remove</ActionButton>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <Card title="Add a candidate">
        <ActionForm action={addAssessmentCandidate} className="space-y-4">
          <input type="hidden" name="assessmentId" value={assessmentId} />
          <div>
            <label className="label" htmlFor="named-who">Login ID or email</label>
            <input id="named-who" name="who" className="input" required maxLength={200} autoComplete="off" />
          </div>
          {dsa && (
            <div>
              <label className="label" htmlFor="named-variant">Variant</label>
              <select id="named-variant" name="variant" className="input" defaultValue="auto">
                <option value="auto">Auto (spread evenly)</option>
                <option value="1">Test 1</option>
                <option value="2">Test 2</option>
                <option value="3">Test 3</option>
              </select>
              <span className="mt-1 block text-xs text-ink-400">A candidate keeps one variant for good. A pick has no effect if they already have one.</span>
            </div>
          )}
          <Submit>Add candidate</Submit>
        </ActionForm>
      </Card>
    </div>
  );
}

async function Results({ assessmentId, scope, negative, college, batch, dept, role, sort, readOnly = false, csv = false }: { assessmentId: string; scope?: Sight; negative: number; college?: string; batch?: string; dept?: string; role?: string; sort?: string; readOnly?: boolean; csv?: boolean }) {
  // Server authority: a College Admin's own college wins over ?college=; unknown values just match nothing.
  const own = ownCollege(scope);
  const filter = parseGroupFilter({ college, batch, dept, role }, own);
  const jobRoles = await prisma.jobRole.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  // Based on what the user set in the URL, not the forced College Admin scope.
  const filtered = !!((!own && college) || batch || dept || role);
  const mayShow = await attemptsIn(scope);
  const rows = await rankings(assessmentId, filter, mayShow);
  const opts = await groupOptions({ assessmentId, scope });
  // Subject columns: names and scores only, never question text (BR-008).
  const asm = await prisma.assessment.findUnique({ where: { id: assessmentId }, select: { subjectMix: true, questionCount: true, kind: true } });
  const dsa = asm?.kind === "DSA_LLD";
  const mixKeys = Object.keys((asm?.subjectMix ?? {}) as object);
  // DSA + LLD: the sections take the place of subjects (dsa-lld FR-7); Hard DSA only for old results (dsa-lld-25).
  const subjects = dsa ? resultSections(rows.map((r) => r.subjectScores)).map((x) => ({ id: x.key as string, name: x.label })) : await prisma.subject.findMany({ where: { id: { in: mixKeys } }, select: { id: true, name: true }, orderBy: { name: "asc" } });
  const hasIq = !dsa && (asm?.questionCount ?? 0) > 0;
  // Sorting only reorders rows; the Rank column stays the combined rank. Unknown values fall back to overall.
  const sortKey = (sort === "iq" && hasIq) || subjects.some((s) => s.id === sort) ? sort! : "overall";
  if (sortKey !== "overall") {
    const val = (r: (typeof rows)[number]) => (sortKey === "iq" ? r.iq : ((r.subjectScores ?? {}) as Partial<SubjectScores>)[sortKey]?.percent) ?? -1;
    rows.sort((x, y) => val(y) - val(x));
  }
  const q = (p: Record<string, string | undefined>) => `?${new URLSearchParams(Object.entries({ tab: "results", sort: sortKey === "overall" ? undefined : sortKey, ...(own ? {} : { college }), batch, dept, role, ...p }).filter((e): e is [string, string] => !!e[1]))}`;
  const iqIds = (r: (typeof rows)[number]) => (r.items as unknown as AttemptItem[]).filter((i) => dsa || !i.s).map((i) => i.q);
  const others = await prisma.attempt.findMany({ where: { assessmentId, replacedAt: null, status: { in: ["IN_PROGRESS", "TERMINATED", "INVALIDATED"] }, ...mayShow }, include: { candidate: { select: { id: true, name: true, college: { select: { code: true } } } } } });
  const exportQs = new URLSearchParams(Object.entries({ ...(own ? {} : { college }), batch, dept, role }).filter((e): e is [string, string] => !!e[1])).toString();
  const exportHref = `/api/export/assessment/${assessmentId}${exportQs ? `?${exportQs}` : ""}`;
  return (
    <div className="space-y-6">
      <form method="get" className="flex flex-wrap items-end gap-3">
        <input type="hidden" name="tab" value="results" />
        {sortKey !== "overall" && <input type="hidden" name="sort" value={sortKey} />}
        {!own && (
          <div><label className="label" htmlFor="f-college">Organisation</label>
            <select id="f-college" name="college" defaultValue={college ?? ""} className="input"><option value="">All</option>{opts.colleges.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        )}
        <div><label className="label" htmlFor="f-batch">Batch</label>
          <select id="f-batch" name="batch" defaultValue={batch ?? ""} className="input"><option value="">All</option>{opts.notSetBatch && <option value={NOT_SET}>Not set</option>}{opts.batches.map((b) => <option key={b} value={b}>{b}</option>)}</select></div>
        <div><label className="label" htmlFor="f-dept">Branch</label>
          <select id="f-dept" name="dept" defaultValue={dept ?? ""} className="input"><option value="">All</option>{opts.notSetBranch && <option value={NOT_SET}>Not set</option>}{opts.branches.map((d) => <option key={d} value={d}>{d}</option>)}</select></div>
        {jobRoles.length > 0 && (
          <div><label className="label" htmlFor="f-role">Role</label>
            <select id="f-role" name="role" defaultValue={role ?? ""} className="input"><option value="">All</option>{jobRoles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></div>
        )}
        <button type="submit" className="btn-dark btn-sm">Apply</button>
        <span className="text-sm text-ink-500">{rows.length} {rows.length === 1 ? "candidate" : "candidates"}</span>
      </form>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {subjects.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-500">
            Sort by
            <Link href={q({ sort: undefined })} className={sortKey === "overall" ? "btn-dark btn-sm" : "btn-outline btn-sm"}>Overall</Link>
            {hasIq && <Link href={q({ sort: "iq" })} className={sortKey === "iq" ? "btn-dark btn-sm" : "btn-outline btn-sm"}>IQ</Link>}
            {subjects.map((s) => <Link key={s.id} href={q({ sort: s.id })} className={sortKey === s.id ? "btn-dark btn-sm" : "btn-outline btn-sm"}>{s.name}</Link>)}
          </div>
        )}
        {csv && rows.length > 0 && <a href={exportHref} className="btn-primary btn-sm">Export CSV</a>}
      </div>
      <Card pad={false}>
        {rows.length === 0 ? (
          <div className="p-5"><Empty title={filtered ? "No candidates match these filters" : "No scored attempts yet"} body={filtered ? "Widen the filters to see more." : "Candidates appear here, ranked, as they finish."} /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>Rank</th><th>Candidate</th><th>Organisation</th><th>Roles</th><th>Branch · Batch</th>{dsa && <th>Variant</th>}<th className="text-right">Correct</th>{negative > 0 && <th className="text-right">Raw score</th>}{!dsa && <th className="text-right">IQ</th>}{subjects.map((s) => <th key={s.id} className="text-right">{s.name}</th>)}{subjects.length > 0 && <th className="text-right">{dsa ? "Total" : "Overall"}</th>}<th className="text-right">Cohort %ile</th><th>Integrity</th><th /></tr></thead>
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
                      <td className="text-xs">{r.candidate.jobRoles.map((j) => j.role.name).sort().join(", ") || "—"}</td>
                      <td className="text-xs text-ink-500">{r.candidate.department ?? "—"} · {r.candidate.batch ?? "—"}</td>
                      {dsa && <td>{r.variant ? `Test ${r.variant}` : "—"}</td>}
                      <td className="text-right tabular-nums">{r.correctCount}/{total}</td>
                      {negative > 0 && <td className="text-right tabular-nums">{total ? ((r.correctCount ?? 0) - negative * wrong).toFixed(2) : "—"}</td>}
                      {!dsa && <td className="text-right font-display text-lg font-semibold tabular-nums">{r.iq ?? "—"}</td>}
                      {subjects.map((s) => {
                        const v = ss[s.id];
                        return <td key={s.id} className="whitespace-nowrap text-right tabular-nums">{v ? <>{v.score}/{v.max} · {Math.round(v.percent)}%{v.passed !== null && <Badge className="ml-1" tone={v.passed ? "green" : "red"}>{v.passed ? "pass" : "fail"}</Badge>}</> : "—"}</td>;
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

const RETEST_STATUS: Record<string, string> = { SUBMITTED: "Finished", AUTO_SUBMITTED: "Finished", TERMINATED: "Terminated", INVALIDATED: "Invalidated" };

/** notify-students AC-1: email assigned candidates who haven't started this open test. */
async function NotifyTestCard({ assessmentId }: { assessmentId: string }) {
  const where = await notStartedWhere(assessmentId);
  const [count, noEmail] = await Promise.all([prisma.user.count({ where }), prisma.user.count({ where: { ...where, email: null } })]);
  return (
    <Card title="Tell candidates the test is open">
      <NotifyButton action={notifyTestOpen.bind(null, assessmentId)} count={count} noEmail={noEmail} what="an email with the test link and closing time" />
    </Card>
  );
}

/** retest FR-001, FR-002: students who can be given a re-test (not by an Organisation Admin). Mid-test students are left out (BR-003). */
async function RetestCard({ assessmentId, scope }: { assessmentId: string; scope: Sight }) {
  const sel = { id: true, name: true, loginId: true, email: true, rollNumber: true, college: { select: { code: true } } } as const;
  const [current, open, notStartedW] = await Promise.all([
    prisma.attempt.findMany({ where: { AND: [await attemptsIn(scope)], assessmentId, replacedAt: null, status: { not: "IN_PROGRESS" } }, select: { id: true, status: true, candidate: { select: sel } } }),
    prisma.retest.findMany({ where: { assessmentId, openUntil: { gt: new Date() } }, select: { userId: true, openUntil: true } }),
    notStartedWhere(assessmentId),
  ]);
  // Did not start: assigned by group or named, no current attempt (same group match as assessmentsForCandidate).
  const notStarted = await prisma.user.findMany({
    where: { AND: [notStartedW, peopleIn(scope)] },
    select: sel,
    orderBy: { name: "asc" },
    take: 5000,
  });
  const openBy = new Map(open.map((r) => [r.userId, r.openUntil]));
  const who = (c: { loginId: string | null; email: string | null; rollNumber: string | null }) => c.rollNumber ?? c.loginId ?? c.email ?? "";
  const rows: RetestRow[] = [
    ...current.map((x) => ({ userId: x.candidate.id, name: x.candidate.name, sub: who(x.candidate), college: x.candidate.college?.code ?? "—", status: RETEST_STATUS[x.status] ?? x.status, attemptId: x.id })),
    ...notStarted.map((c) => ({ userId: c.id, name: c.name, sub: who(c), college: c.college?.code ?? "—", status: openBy.has(c.id) ? `Re-test open until ${fmtDate(openBy.get(c.id)!)}` : "Did not start", attemptId: null })),
  ].sort((x, y) => x.status.localeCompare(y.status) || x.name.localeCompare(y.name));
  const now = new Date();
  return (
    <Card title="Re-test" className="mt-6" pad={false}>
      <p className="px-4 pt-4 text-sm text-ink-500">Let selected candidates take this test again until a deadline, even after it closes. Their current attempt stays as history and stops counting.</p>
      <RetestPanel assessmentId={assessmentId} rows={rows} defaultUntil={toIstInput(new Date(now.getTime() + 24 * 3600_000))} minUntil={toIstInput(now)} maxUntil={toIstInput(new Date(now.getTime() + 30 * 24 * 3600_000))} />
    </Card>
  );
}
