import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { attemptsIn } from "@/lib/drive-access";
import { may } from "@/lib/modules";
import { sightOf } from "@/lib/sight";
import { trailFor } from "@/lib/drives-server";
import { DECISION_LABEL } from "@/lib/drives";
import { offersFor } from "@/lib/offers/access";
import { LIVE, OFFER_LABEL, OFFER_TONE } from "@/lib/offers/terms";
import { viewerFor } from "@/lib/people/access";
import { jobsFor } from "@/lib/openings/resume";
import { REC_LABEL, avgRating, type Recommendation } from "@/lib/interviews";
import { CONSOLE_ROLES, isSuperAdmin, isTeamRole, manages, sees } from "@/lib/access";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import ResetPasswordButton from "@/components/ResetPasswordButton";
import { HrResumeUpload, JobRolesEditor } from "@/components/StudentHrTools";
import DeleteForever from "@/components/DeleteForever";
import { deleteCandidate, resetPassword, saveResumeUrl, toggleUser } from "../../actions";
import { loadCandidateView, teamAssessmentIds } from "@/lib/access-server";
import { loadComments } from "@/lib/comments-server";
import { CommentThread } from "@/components/CommentThread";
import { EMPTY_PROFILE, ProfileInput, type Profile } from "@/lib/profile";
import { Badge, Card, Empty, PageHeader, fmtDate, statusTone } from "@/components/ui";

export const dynamic = "force-dynamic";

const kb = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

export default async function CandidateProfilePage({ params, searchParams }: { params: { id: string }; searchParams: { before?: string } }) {
  const u = await requireAccess("CANDIDATES", "SEE", ...CONSOLE_ROLES);
  const view = await loadCandidateView(u, params.id);
  if (view !== "full" && view !== "fields") notFound(); // 404, not 403: do not reveal the candidate exists
  const team = isTeamRole(u);
  const tests = u.role !== "STAFF" || may(u, "TESTS", "SEE"); // each part of the page asks its own module
  const [c, row, resume, attempts] = await Promise.all([
    prisma.user.findUnique({ where: { id: params.id }, select: { name: true, email: true, active: true, loginId: true, department: true, batch: true, college: { select: { name: true } }, jobRoles: { select: { roleId: true, role: { select: { name: true } } } } } }),
    prisma.candidateProfile.findUnique({ where: { userId: params.id } }),
    view === "full" ? prisma.resumeFile.findUnique({ where: { userId: params.id }, select: { name: true, size: true, uploadedAt: true } }) : null, // never the bytes
    // Team roles see only attempts on their team assessments; hiring admins and the college admin (already scoped by the view) see all.
    !tests ? [] : prisma.attempt.findMany({
      where: { candidateId: params.id, ...(team ? { assessmentId: { in: await teamAssessmentIds(u.id) } } : await attemptsIn(sightOf(u))) },
      orderBy: { startedAt: "desc" },
      select: { id: true, status: true, iq: true, startedAt: true, replacedAt: true, assessment: { select: { title: true } } },
    }),
  ]);
  if (!c) notFound();
  const hr = manages(u, "CANDIDATES");
  const jobs = await jobsFor(u, params.id);
  const roleOptions = hr ? await prisma.jobRole.findMany({ where: { OR: [{ active: true }, { students: { some: { userId: params.id } } }] }, orderBy: { name: "asc" }, select: { id: true, name: true, active: true } }) : [];
  const viewer = sees(u, "OFFERS") ? await viewerFor(u, undefined, "OFFERS") : null;
  const offers = viewer ? await offersFor(viewer, { candidateId: params.id }) : null; // null: they see nothing of offers
  const trails = team ? [] : await trailFor(params.id, sightOf(u)); // hiring-drives: per-student trail
  const selectedIn = trails.find((t) => t.student.selected);
  // interview-scheduling: interviewer recommendations on the trail, HR / Super Admin only.
  const recs = sees(u, "INTERVIEWS") && trails.length
    ? new Map((await prisma.interviewBooking.findMany({ where: { studentId: params.id, scorecard: { isNot: null } }, select: { id: true, roundId: true, scorecard: { select: { recommendation: true, ratings: true } } } })).map((x) => [x.roundId, x]))
    : new Map<string, { id: string; scorecard: { recommendation: Recommendation; ratings: unknown } | null }>();
  const beforeRaw = new Date(searchParams.before ?? "");
  const thread = view === "full" ? await loadComments(u, { candidateId: params.id }, { take: 200, before: isNaN(beforeRaw.getTime()) ? undefined : beforeRaw }, team ? await teamAssessmentIds(u.id) : undefined) : { rows: [], olderBefore: null };
  let p: Profile = EMPTY_PROFILE;
  if (row) {
    const r = ProfileInput.safeParse({ phone: row.phone ?? "", summary: row.summary, links: row.links, education: row.education, experience: row.experience, skills: row.skills });
    if (r.success) p = r.data; // bad stored data falls back to an empty profile
  }
  const empty = !p.phone && !p.summary && !p.links.length && !p.education.length && !p.experience.length && !p.skills.length;

  return (
    <>
      <PageHeader
        kicker="Candidate"
        title={c.name}
        subtitle={team ? undefined : `${c.email ?? "—"} · ${c.college ? `${c.college.name} · ${c.department ?? "—"} · batch ${c.batch ?? "—"}` : "no organisation"}${c.active ? "" : " · disabled"}`}
        actions={hr && <>
          <ResetPasswordButton action={resetPassword.bind(null, params.id)} />
          <ActionButton action={toggleUser.bind(null, params.id)} confirm={c.active ? "Disable this candidate?" : "Re-enable this candidate?"}>{c.active ? "Disable" : "Enable"}</ActionButton>
        </>}
      />
      <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
        <div className="space-y-6">
          <Card title="Profile">
            {empty ? (
              <p className="text-sm text-ink-500">No profile yet. It appears here once the candidate fills it in.</p>
            ) : (
              <div className="space-y-5 text-sm text-ink-700">
                {p.summary && <p className="whitespace-pre-line leading-relaxed">{p.summary}</p>}
                {p.phone && <div><div className="label">Phone</div>{p.phone}</div>}
                {p.links.length > 0 && (
                  <div><div className="label">Links</div>
                    <ul>{p.links.map((l) => <li key={l}><a href={l} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-700 hover:underline">{l}</a></li>)}</ul>
                  </div>
                )}
                {p.education.length > 0 && (
                  <div><div className="label">Education</div>
                    <ul className="space-y-1">{p.education.map((e, i) => (
                      <li key={i}><span className="font-medium text-ink-900">{e.institution}</span>{[e.degree, e.field].filter(Boolean).length > 0 && ` · ${[e.degree, e.field].filter(Boolean).join(", ")}`}{(e.startYear || e.endYear) && ` · ${e.startYear ?? ""}–${e.endYear ?? ""}`}{e.score && ` · ${e.score}`}</li>
                    ))}</ul>
                  </div>
                )}
                {p.experience.length > 0 && (
                  <div><div className="label">Experience</div>
                    <ul className="space-y-2">{p.experience.map((e, i) => (
                      <li key={i}><span className="font-medium text-ink-900">{e.organisation}</span>{e.title && ` · ${e.title}`}{(e.start || e.end) && ` · ${e.start}–${e.end}`}{e.description && <p className="whitespace-pre-line text-ink-500">{e.description}</p>}</li>
                    ))}</ul>
                  </div>
                )}
                {p.skills.length > 0 && (
                  <div><div className="label">Skills</div><div className="flex flex-wrap gap-1.5">{p.skills.map((s) => <Badge key={s}>{s}</Badge>)}</div></div>
                )}
              </div>
            )}
          </Card>
          {view === "full" && (
            <Card title="Comments" pad={false}>
              <CommentThread
                candidateId={params.id}
                comments={thread.rows}
                attemptOptions={attempts.map((a) => ({ id: a.id, label: `${a.assessment.title} · ${fmtDate(a.startedAt, false)}` }))}
                olderHref={thread.olderBefore ? `?before=${encodeURIComponent(thread.olderBefore)}` : undefined}
              />
            </Card>
          )}
        </div>
        <div className="space-y-6">
          {offers && (viewer?.scope || offers.length > 0) && (
            <Card title="Offers">
              {offers.length > 0 && <ul className="mb-3 space-y-2 text-sm">{offers.map((o) => <li key={o.id}>{o.mayOpen && <Link href={`/console/offers/${o.id}`} className="mr-2 font-semibold text-brand-700 hover:underline">Open offer</Link>}<Badge tone={OFFER_TONE[o.state]}>{OFFER_LABEL[o.state]}</Badge></li>)}</ul>}
              {viewer?.scope && manages(u, "OFFERS") && !offers.some((o) => LIVE.includes(o.state) || o.state === "EXPIRED" || (o.state === "JOINED" && !o.left)) && <Link href={`/console/offers/new?${new URLSearchParams({ candidate: params.id, ...(selectedIn && { drive: selectedIn.drive.id }) })}`} className="btn-outline btn-sm">Make offer</Link>}
            </Card>
          )}
          {jobs.length > 0 && (
            <Card title="Applied for">
              <ul className="space-y-3 text-sm">
                {jobs.map((j) => (
                  <li key={j.id}>
                    {sees(u, "OPENINGS") ? <Link href={`/console/openings/${j.openingId}/${j.id}`} className="break-words font-semibold text-brand-700 hover:underline">{j.title}</Link> : <span className="break-words font-medium text-ink-900">{j.title}</span>}
                    <p className="text-ink-500">{j.source} · {fmtDate(j.on, false)}{j.file && <> · <a href={`/api/application-files/${j.id}`} className="font-semibold text-brand-700 hover:underline">Download resume</a></>}</p>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <Card title="Roles">
            {hr ? (
              <JobRolesEditor userId={params.id} options={roleOptions} selected={c.jobRoles.map((j) => j.roleId)} />
            ) : (
              <p className="text-sm text-ink-700">{c.jobRoles.length ? c.jobRoles.map((j) => j.role.name).sort().join(", ") : "No roles"}</p>
            )}
          </Card>
          {view === "full" && (
            <Card title="Resume">
              {resume ? (
                <p className="text-sm text-ink-700">
                  <span className="font-medium text-ink-900">{resume.name}</span> · {kb(resume.size)} · uploaded {fmtDate(resume.uploadedAt)}{" "}
                  <a className="font-semibold text-brand-700 hover:underline" href={`/api/resume/${encodeURIComponent(params.id)}`}>Download resume</a>
                </p>
              ) : (
                <p className="text-sm text-ink-500">No resume yet. It appears here once the candidate uploads one.</p>
              )}
              {row?.resumeUrl && (
                <p className="mt-2 text-sm">
                  <a className="font-semibold text-brand-700 hover:underline" href={row.resumeUrl} target="_blank" rel="noopener noreferrer">Open resume link</a>
                </p>
              )}
              {hr && (
                <div className="mt-4 space-y-4 border-t border-ink-100 pt-4">
                  <HrResumeUpload userId={params.id} />
                  <ActionForm action={saveResumeUrl} className="space-y-2">
                    <input type="hidden" name="userId" value={params.id} />
                    <label className="label" htmlFor="resume-url">Resume link</label>
                    <input id="resume-url" name="url" type="url" className="input" maxLength={500} defaultValue={row?.resumeUrl ?? ""} placeholder="https://drive.google.com/…" />
                    <Submit className="btn-outline btn-sm">Save link</Submit>
                  </ActionForm>
                </div>
              )}
            </Card>
          )}
          {trails.length > 0 && (
            <Card title="Drives" pad={false}>
              <ul className="divide-y divide-ink-100 text-sm">
                {trails.map((t) => (
                  <li key={t.drive.id} className="px-5 py-3">
                    <div className="flex items-center justify-between gap-3">
                      <Link href={`/console/drives/${t.drive.id}`} className="font-medium hover:underline">{t.drive.title}</Link>
                      <span className="text-xs text-ink-500">{t.drive.role}{t.student.selected && <> · <Badge tone="green">Selected</Badge></>}</span>
                    </div>
                    <ol className="mt-2 flex flex-wrap gap-2 text-xs">
                      {t.rounds.map((r, i) => {
                        const c = t.student.cells[i];
                        const tone = c.decision === "SHORTLISTED" || c.decision === "PASS" ? "green" : c.decision ? "red" : c.admitted ? "amber" : "gray";
                        return <li key={r.id}><Badge tone={tone}>{r.order}. {r.title}: {c.score != null ? `${Math.round(c.score)} · ` : ""}{c.decision ? DECISION_LABEL[c.decision] : c.admitted ? "Pending" : "Not reached"}</Badge>{c.changed && <span className="ml-1 font-medium text-amber-700">Result changed after decision</span>}{recs.get(r.id)?.scorecard && <Link href={`/console/interviews/${recs.get(r.id)!.id}`} className="ml-1 font-medium text-ink-600 hover:underline">Interviewer: {REC_LABEL[recs.get(r.id)!.scorecard!.recommendation]}{avgRating(recs.get(r.id)!.scorecard!.ratings) != null && ` · ${avgRating(recs.get(r.id)!.scorecard!.ratings)} / 5`}</Link>}</li>;
                      })}
                    </ol>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {tests && <Card title="Attempts" pad={false}>
            {attempts.length === 0 ? (
              <div className="p-5"><Empty title="No attempts yet" body="Tests this candidate takes appear here." /></div>
            ) : (
              <ul className="divide-y divide-ink-100 text-sm">
                {attempts.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-3 px-5 py-3">
                    <span><span className="font-medium">{a.assessment.title}</span> <span className="text-ink-400">· {fmtDate(a.startedAt)}</span></span>
                    <span className="flex items-center gap-3">
                      {a.iq !== null && <span className="tabular-nums text-ink-500">IQ {a.iq}</span>}
                      {a.replacedAt && <Badge tone="amber">Replaced by re-test</Badge>}
                      <Badge tone={statusTone(a.status)}>{a.status.replace("_", " ").toLowerCase()}</Badge>
                      <Link href={`/console/attempts/${a.id}`} className="text-xs font-semibold text-brand-600">Review →</Link>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>}
        </div>
      </div>
      {isSuperAdmin(u) && (
        <Card title="Delete candidate" className="mt-6">
          <DeleteForever action={deleteCandidate} id={params.id} expected={c.loginId ?? c.email ?? ""}>
            Deletes {c.name} and everything about them, for good: {attempts.length} attempt{attempts.length === 1 ? "" : "s"} with results, certificates, proctoring flags and photos, plus their profile, resume, comments and email history. This can’t be undone.
          </DeleteForever>
        </Card>
      )}
    </>
  );
}
