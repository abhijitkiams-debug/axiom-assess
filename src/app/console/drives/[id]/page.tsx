import { Fragment } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { isId, manages, sees } from "@/lib/access";
import { tick } from "@/lib/modules";
import { collegesIn, ownCollege, sightOf, testsIn, wholeDrive, type Sight } from "@/lib/sight";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import { Badge, Card, Empty, PageHeader, Tabs, fmtDate } from "@/components/ui";
import { DECISION_LABEL, DRIVE_TONE, filterBoardRows, sortComparison } from "@/lib/drives";
import { mergeValues } from "@/lib/groups";
import { offersFor, type OfferBrief } from "@/lib/offers/access";
import { LIVE, OFFER_LABEL, OFFER_TONE, type OfferState } from "@/lib/offers/terms";
import { viewerFor } from "@/lib/people/access";
import { getBaseUrl } from "@/lib/settings";
import { RoundShareLink } from "@/components/RoundDecisions";
import { comparison, leaderboard, loadBoard, type Board } from "@/lib/drives-server";
import { willHappen } from "@/lib/plan/rules";
import { addRound, moveRound, removeRound, setDriveStatus, updateDrive } from "../../drive-actions";
import { pauseMoves, takeRolePlan } from "../../plan-actions";

export const dynamic = "force-dynamic";

const TABS = ["Rounds", "Leaderboard", "Organisations"] as const;
const inAddress = (t: (typeof TABS)[number]) => (t === "Organisations" ? "colleges" : t.toLowerCase()); // links already sent keep working
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 120) : undefined);

/** hiring-drives Parts 2 and 4: rounds, leaderboard and college comparison. College Admins see their college only, read-only. */
export default async function DrivePage({ params, searchParams }: { params: { id: string }; searchParams: { tab?: string; college?: string; dept?: string; batch?: string; sort?: string } }) {
  const u = await requireRole("SUPER_ADMIN", "HR", "COLLEGE_ADMIN", "STAFF"); // a company-made role finds the drives of its modules only
  if (!isId(params.id)) notFound();
  const scope = sightOf(u);
  const b = await loadBoard(params.id, scope);
  if (!b) notFound();
  const { drive } = b;
  const { opening } = drive;
  const hr = manages(u, opening ? "OPENINGS" : "CAMPUS") && wholeDrive(scope, drive);
  const tabs = TABS.filter((t) => !opening || t !== "Organisations");
  const tab = tabs.find((t) => inAddress(t) === searchParams.tab) ?? "Rounds";
  const base = `/console/drives/${drive.id}`;
  const viewer = sees(u, "OFFERS") && tab === "Leaderboard" ? await viewerFor(u, undefined, "OFFERS") : null;
  const offers = viewer && (await offersFor(viewer, { driveId: drive.id }));
  const college = !ownCollege(scope) && typeof searchParams.college === "string" ? searchParams.college : undefined;
  return (
    <>
      <PageHeader
        kicker={opening ? <Link href={`/console/openings/${opening.id}`} className="hover:underline">Back to applicants</Link> : <Link href="/console/drives" className="hover:underline">Drives</Link>}
        title={drive.title}
        subtitle={opening ? drive.role.name : <>{drive.role.name} · {drive.colleges.map((c) => c.college.name).join(", ")} · <Badge tone={DRIVE_TONE[drive.status]}>{drive.status.toLowerCase()}</Badge></>}
        actions={hr && !opening ? (
          <div className="flex gap-2">
            {drive.status !== "RUNNING" && <ActionButton className="btn-primary btn-sm" action={setDriveStatus.bind(null, drive.id, "RUNNING")} confirm="Run the drive? Candidates admitted to a round can then open its test while the test is open.">Run drive</ActionButton>}
            {drive.status === "RUNNING" && <ActionButton action={setDriveStatus.bind(null, drive.id, "CLOSED")} confirm="Close the drive? Its round tests stop opening through the drive.">Close drive</ActionButton>}
          </div>
        ) : undefined}
      />
      <Tabs items={tabs.map((t) => ({ href: `${base}?tab=${inAddress(t)}`, label: t }))} active={tab} />
      {tab === "Rounds" && <RoundsTab b={b} hr={hr} shares={tick(u, "DOWNLOADS")} scope={scope} />}
      {tab === "Leaderboard" && <LeaderboardTab b={b} college={college} dept={str(searchParams.dept)} batch={str(searchParams.batch)} offers={offers} makes={!!viewer?.scope && manages(u, "OFFERS")} csv={tick(u, "DOWNLOADS")} />}
      {tab === "Organisations" && <CollegesTab b={b} sort={str(searchParams.sort) ?? "college"} />}
      {tab === "Rounds" && hr && !opening && <SettingsCard id={drive.id} title={drive.title} selected={drive.colleges.map((c) => c.collegeId)} scope={scope} />}
    </>
  );
}

async function RoundsTab({ b, hr, shares, scope }: { b: Board; hr: boolean; shares: boolean; scope: Sight }) {
  const { drive, rounds, students } = b;
  const [tests, plan] = hr ? await Promise.all([
    prisma.assessment.findMany({ where: { archived: false, ...testsIn(scope) }, orderBy: { createdAt: "desc" }, select: { id: true, title: true, published: true } }),
    rounds.length ? 0 : prisma.planRound.count({ where: { roleId: drive.roleId } }),
  ]) : [[], 0];
  const onPlan = hr && drive.rounds.some((r) => r.moves);
  return (
    <div className={hr ? "grid gap-6 xl:grid-cols-[1fr_360px]" : ""}>
      {rounds.length === 0 ? (
        <Empty title="No rounds yet" body={plan ? `Start with the hiring plan for ${drive.role.name}, or add round 1 yourself.` : hr ? "Add round 1, usually the aptitude test." : "Rounds appear here once HR adds them."}
          action={plan ? <ActionForm action={takeRolePlan} className="[&>div:last-child:empty]:hidden"><input type="hidden" name="driveId" value={drive.id} /><Submit confirm={drive.opening ? "Use the role’s plan? If round 1 moves by itself, people who applied enter it within a minute." : undefined}>Use the role’s plan</Submit></ActionForm> : undefined} />
      ) : (
        <Card pad={false} className="min-w-0"
          title={onPlan ? (drive.movesPausedAt ? `The plan is paused since ${fmtDate(drive.movesPausedAt)}` : "People move on by themselves") : undefined}
          action={onPlan ? <ActionButton className={drive.movesPausedAt ? "btn-primary btn-sm" : undefined} action={pauseMoves.bind(null, drive.id, !drive.movesPausedAt)}>{drive.movesPausedAt ? "Let the plan go on" : "Pause the plan"}</ActionButton> : undefined}>
          <div className="relative overflow-x-auto">
            <table className="table">
              <thead><tr><th>#</th><th>Round</th><th>Test window</th><th className="text-right">In round</th><th className="text-right">Cleared</th><th className="text-right">Pending</th>{hr && <th><span className="sr-only">Actions</span></th>}</tr></thead>
              <tbody>
                {rounds.map((r, i) => {
                  const inRound = students.filter((s) => s.cells[i].admitted);
                  const cleared = inRound.filter((s) => s.cells[i].decision === "SHORTLISTED" || s.cells[i].decision === "PASS").length;
                  const pending = inRound.filter((s) => !s.cells[i].decision).length;
                  return (
                    <tr key={r.id}>
                      <td className="tabular-nums">{r.order}</td>
                      <td>
                        <Link href={`/console/drives/${drive.id}/rounds/${r.id}`} className="font-semibold hover:underline">{r.title}</Link>
                        <div className="text-xs text-ink-500">{r.kind === "INTERVIEW" ? "Interview · Pass / Fail" : r.assessment ? <>Test: {r.assessment.title}{!r.assessment.published && " (not published)"}</> : <span className="text-rose-700">Test removed. Remove this round and add another.</span>}</div>
                        {onPlan && <div className="mt-1 text-xs text-ink-700">{willHappen(drive.rounds[i], i === rounds.length - 1, i === 0 && !!drive.opening)}</div>}
                      </td>
                      <td className="text-xs">{r.assessment ? `${fmtDate(r.assessment.startsAt)} – ${fmtDate(r.assessment.endsAt)}` : "—"}</td>
                      <td className="text-right tabular-nums">{inRound.length}</td>
                      <td className="text-right tabular-nums">{cleared}</td>
                      <td className="text-right tabular-nums">{pending}</td>
                      {hr && (
                        <td className="whitespace-nowrap text-right">
                          <span className="inline-flex gap-1">
                            {i > 0 && <ActionButton className="btn-ghost btn-sm" action={moveRound.bind(null, r.id, "up")}><span aria-label={`Move ${r.title} up`}>↑</span></ActionButton>}
                            {i < rounds.length - 1 && <ActionButton className="btn-ghost btn-sm" action={moveRound.bind(null, r.id, "down")}><span aria-label={`Move ${r.title} down`}>↓</span></ActionButton>}
                            <ActionButton className="btn-ghost btn-sm" action={removeRound.bind(null, r.id)} confirm={`Remove round ${r.order} (${r.title})?`}>Remove</ActionButton>
                          </span>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {hr && (
        <Card title={`Add round ${rounds.length + 1}`}>
          <ActionForm action={addRound} className="space-y-3">
            <input type="hidden" name="driveId" value={drive.id} />
            <div><label className="label" htmlFor="r-kind">Type</label>
              <select id="r-kind" name="kind" className="input"><option value="TEST">Test</option><option value="INTERVIEW">Interview (Pass / Fail)</option></select></div>
            <div><label className="label" htmlFor="r-test">Test (for a test round)</label>
              <select id="r-test" name="assessmentId" className="input"><option value="">Choose…</option>{tests.map((t) => <option key={t.id} value={t.id}>{t.title}{t.published ? "" : " (draft)"}</option>)}</select></div>
            <div><label className="label" htmlFor="r-title">Round title (optional)</label><input id="r-title" name="title" className="input" maxLength={120} placeholder="Defaults to the test's title" /></div>
            {rounds.length > 0 && <p className="text-xs text-ink-500">Round 2 and later: only candidates shortlisted in the previous round take the test{drive.opening ? "." : ", so don’t assign it to organisations."}</p>}
            <Submit>Add round</Submit>
          </ActionForm>
        </Card>
      )}
      {hr && shares && rounds.length > 0 && (
        <Card title="Share the selected list" className="xl:col-start-2">
          <p className="mb-3 text-sm text-ink-500">A read-only page of the {drive.opening ? "people" : "students"} who passed the last round ({rounds[rounds.length - 1].title}): {drive.opening ? "names only" : "name, organisation and roll number"}. It is the last round&apos;s link; if you add a round later, share that round&apos;s link instead.</p>
          <RoundShareLink roundId={rounds[rounds.length - 1].id} token={rounds[rounds.length - 1].shareToken} origin={await getBaseUrl()} />
        </Card>
      )}
    </div>
  );
}

async function SettingsCard({ id, title, selected, scope }: { id: string; title: string; selected: string[]; scope: Sight }) {
  const colleges = await prisma.college.findMany({ where: { AND: [collegesIn(scope)], OR: [{ active: true }, { id: { in: selected } }] },orderBy: { name: "asc" }, select: { id: true, name: true } });
  return (
    <Card title="Drive settings" className="mt-6">
      <ActionForm action={updateDrive} className="grid gap-3 md:grid-cols-2">
        <input type="hidden" name="id" value={id} />
        <div><label className="label" htmlFor="s-title">Title</label><input id="s-title" name="title" className="input" defaultValue={title} required minLength={2} maxLength={120} /></div>
        <fieldset>
          <legend className="label">Organisations</legend>
          <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-ink-100 p-2">
            {colleges.map((c) => <label key={c.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="colleges" value={c.id} defaultChecked={selected.includes(c.id)} /> {c.name}</label>)}
          </div>
          <p className="mt-1 text-xs text-ink-500">Removing an organisation keeps its candidates&apos; decisions. They just stop joining round 1.</p>
        </fieldset>
        <div><Submit>Save drive</Submit></div>
      </ActionForm>
    </Card>
  );
}

/** `offers`: latest first; null for a College Admin, and then nothing here mentions offers. `makes`: may make offers. */
function LeaderboardTab({ b, college, dept, batch, offers, makes, csv }: { b: Board; college?: string; dept?: string; batch?: string; offers: OfferBrief[] | null; makes: boolean; csv: boolean }) {
  const offerOf = new Map((offers ?? []).toReversed().map((o) => [o.candidateId, o]));
  const n = (s: OfferState) => [...offerOf.values()].filter((o) => o.state === s).length;
  const rows = filterBoardRows(leaderboard(b), { college, dept, batch });
  const multi = b.drive.colleges.length > 1;
  const branches = mergeValues(b.students.map((s) => s.department));
  const batches = mergeValues(b.students.map((s) => s.batch));
  const qs = new URLSearchParams(Object.entries({ college, dept, batch }).filter((e): e is [string, string] => !!e[1])).toString();
  return (
    <Card pad={false}>
      <div className="flex flex-wrap items-end justify-between gap-3 p-4">
        {!b.drive.opening && <form method="get" className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="tab" value="leaderboard" />
          {multi && <div><label className="label" htmlFor="lb-college">Organisation</label>
            <select id="lb-college" name="college" defaultValue={college ?? ""} className="input"><option value="">All</option>{b.drive.colleges.map((c) => <option key={c.collegeId} value={c.collegeId}>{c.college.name}</option>)}</select></div>}
          <div><label className="label" htmlFor="lb-dept">Branch</label>
            <select id="lb-dept" name="dept" defaultValue={dept ?? ""} className="input"><option value="">All</option>{branches.map((d) => <option key={d}>{d}</option>)}</select></div>
          <div><label className="label" htmlFor="lb-batch">Batch</label>
            <select id="lb-batch" name="batch" defaultValue={batch ?? ""} className="input"><option value="">All</option>{batches.map((d) => <option key={d}>{d}</option>)}</select></div>
          <button className="btn-dark btn-sm">Apply</button>
        </form>}
        {csv && <a className="btn-outline btn-sm" href={`/api/export/drive/${b.drive.id}${qs ? `?${qs}` : ""}`}>Export CSV</a>}
      </div>
      {offers && <p className="px-4 pb-4 text-sm text-ink-700">{leaderboard(b).filter((r) => r.selected).length} selected, {offerOf.size - n("WITHDRAWN")} with an offer: {n("ACCEPTED")} accepted, {n("DECLINED")} declined, {n("JOINED")} joined.</p>}
      {rows.length === 0 ? <div className="p-5"><Empty title={qs ? "No one matches these filters" : "No one has reached a round yet"} body={qs ? "Widen the filters to see more." : "Candidates appear here once they join round 1."} /></div> : (
        <div className="relative overflow-x-auto">
          <table className="table">
            <thead><tr><th className="text-right">Rank</th><th>Candidate</th>{!b.drive.opening && <th>Organisation</th>}<th>Reached</th>{offers && <th>Offer</th>}{b.rounds.map((r) => <th key={r.id}>{r.order}. {r.title}</th>)}<th className="text-right">Avg %ile</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.userId}>
                  <td className="text-right tabular-nums">{r.rank}</td>
                  <td><Link href={`/console/candidates/${r.userId}`} className="font-semibold hover:underline">{r.name}</Link><div className="font-mono text-xs text-ink-400">{r.rollNumber ?? ""}</div></td>
                  {!b.drive.opening && <td className="text-xs">{r.collegeName}</td>}
                  <td>{r.selected ? <Badge tone="green">Selected</Badge> : `Round ${r.reached + 1}`}</td>
                  {offers && <td className="whitespace-nowrap"><OfferCell offer={offerOf.get(r.userId)} start={makes && r.selected ?`/console/offers/new?candidate=${r.userId}&drive=${b.drive.id}` : null} name={r.name} /></td>}
                  {r.cells.map((c, i) => <td key={i} className="whitespace-nowrap text-xs">{c.score != null && <span className="tabular-nums">{Math.round(c.score)} · </span>}{c.decision ? DECISION_LABEL[c.decision] : c.admitted ? "Pending" : "—"}</td>)}
                  <td className="text-right tabular-nums">{r.avgPercentile ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="px-4 pb-4 text-xs text-ink-500">Order: selected first, then the furthest round reached (stopped candidates after the rest), then the average percentile across test rounds.</p>
    </Card>
  );
}

function OfferCell({ offer, start, name }: { offer?: OfferBrief; start: string | null; name: string }) {
  const over = offer && !LIVE.includes(offer.state) && offer.state !== "EXPIRED" && (offer.state !== "JOINED" || offer.left);
  const badge = offer && <Badge tone={OFFER_TONE[offer.state]}>{OFFER_LABEL[offer.state]}</Badge>;
  return (
    <span className="inline-flex items-center gap-2">
      {offer && !offer.mayOpen && badge}
      {offer?.mayOpen && <Link href={`/console/offers/${offer.id}`}>{badge}<span className="sr-only"> offer for {name}</span></Link>}
      {start && (!offer || over) && <Link href={start} className="btn-outline btn-sm">Make offer<span className="sr-only"> to {name}</span></Link>}
    </span>
  );
}

function CollegesTab({ b, sort }: { b: Board; sort: string }) {
  const rows = sortComparison(comparison(b), sort);
  const th = (key: string, label: string, right = true) => (
    <th className={right ? "text-right" : undefined} aria-sort={sort === key ? (key === "college" ? "ascending" : "descending") : undefined}>
      <Link href={`?tab=colleges&sort=${key}`} className={`hover:underline ${sort === key ? "font-semibold text-ink-900" : ""}`}>{label}{sort === key ? (key === "college" ? " ↑" : " ↓") : ""}</Link>
    </th>
  );
  if (!rows.length) return <Empty title="No candidates yet" body={`Candidates at these organisations with the ${b.drive.role.name} role join round 1 and appear here.`} />;
  return (
    <Card pad={false}>
      <div className="overflow-x-auto">
        <table className="table">
          <thead><tr>{th("college", "Organisation", false)}{th("eligible", "Eligible")}{th("sat1", "Sat round 1")}{b.rounds.map((r, i) => <Fragment key={r.id}>{th(`cleared${i + 1}`, `Cleared ${r.order}`)}</Fragment>)}{th("selected", "Selected")}{th("avgR1", "Avg round-1 score")}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.college}>
                <td className="font-semibold">{r.college}</td>
                <td className="text-right tabular-nums">{r.eligible}</td>
                <td className="text-right tabular-nums">{r.sat1}</td>
                {r.cleared.map((n, i) => <td key={i} className="text-right tabular-nums">{n}</td>)}
                <td className="text-right tabular-nums">{r.selected}</td>
                <td className="text-right tabular-nums">{r.avgR1 ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
