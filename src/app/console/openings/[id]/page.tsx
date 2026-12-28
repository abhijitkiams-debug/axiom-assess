import Link from "next/link";
import { notFound } from "next/navigation";
import { HIRING_ROLES } from "@/lib/access";
import { requireRole } from "@/lib/auth";
import { companyId, prisma } from "@/lib/db";
import { AT_ONCE, filterFrom, listApplicants, type Filter } from "@/lib/openings/applicants";
import { closesOn } from "@/lib/openings/cleanup";
import { unanswered } from "@/lib/openings/deciding";
import { allFilled, openingFor, placesFilled, takesApplications } from "@/lib/openings/openings";
import { OPENING_LABEL, OPENING_TONE, REASONS, SOURCES, STAGE_LABEL, STAGES, type OpeningState } from "@/lib/openings/state";
import { companyToday } from "@/lib/people/access";
import { addDays, showDay } from "@/lib/people/fields";
import { getBaseUrl } from "@/lib/settings";
import { answerEveryone, moveOpening } from "../../opening-actions";
import Applicants from "@/components/Applicants";
import CopyLink from "@/components/CopyLink";
import OpeningForm from "@/components/OpeningForm";
import { ActionForm, Submit } from "@/components/forms";
import { Badge, Card, Empty, fmtDate, PageHeader, Pager, pageOf, Tabs } from "@/components/ui";

export const dynamic = "force-dynamic";

const NOTE = "mb-6 rounded-lg bg-amber-50 px-3 py-2 text-sm text-ink-900";

export default async function Opening({ params, searchParams: s }: { params: { id: string }; searchParams: { saved?: string; tab?: string; q?: string; stage?: string; source?: string; page?: string } }) {
  await requireRole(...HIRING_ROLES);
  const o = await openingFor(params.id);
  if (!o) notFound();
  const state = o.state as OpeningState;
  const [today, base, company, silent] = await Promise.all([companyToday(), getBaseUrl(), prisma.company.findUniqueOrThrow({ where: { id: companyId() }, select: { slug: true } }), state === "CLOSED" ? unanswered(o.id) : []]);
  const details = s.tab === "details" || (state === "DRAFT" && !s.tab);
  const address = `${base}/c/${company.slug}/jobs/${o.id}`;
  const here = `/console/openings/${o.id}`;
  const move = (to: OpeningState, label: string, className: string, confirm?: string) => (
    <ActionForm key={to} action={moveOpening} className="[&>div:last-child:empty]:hidden">
      <input type="hidden" name="id" value={o.id} /><input type="hidden" name="to" value={to} />
      <Submit className={className} confirm={confirm}>{label}</Submit>
    </ActionForm>
  );
  const tab = `Applicants ${o._count.applications}`;
  return (
    <>
      <PageHeader
        title={o.drive.title}
        subtitle={<><Badge tone={OPENING_TONE[state]}>{OPENING_LABEL[state]}</Badge><span className="ml-2">{[o.location?.name, `${o.places} ${o.places === 1 ? "place" : "places"}, ${placesFilled(o)} filled`,`${o._count.applications} applied`].filter(Boolean).join(" · ")}</span></>}
        actions={
          <>
            <Link href="/console/openings" className="btn-ghost">Openings</Link>
            {state === "OPEN" && move("PAUSED", "Pause", "btn-outline")}
            {(state === "OPEN" || state === "PAUSED") && move("CLOSED", "Close", "btn-outline", "Close this job? Nobody else can apply. Applications that lead nowhere are deleted 12 months from today.")}
            {state !== "OPEN" && move("OPEN", state === "DRAFT" ? "Open to applicants" : "Open again", "btn-primary")}
          </>
        }
      />
      {s.saved && <p role="status" className="mb-6 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Saved.</p>}
      {state === "OPEN" && !takesApplications(o, today) && <p className={NOTE}>The last day to apply has passed, so nobody can apply. Move that day to take more applications, or close the job.</p>}
      {state !== "CLOSED" && o.retired.length > 0 && <p className={NOTE}>Retired in Structure: {o.retired.join(", ")}. The job still shows it. Choose another under Details if that’s wrong.</p>}
      {(state === "OPEN" || state === "PAUSED") && allFilled(o) && <p className={NOTE}>Everyone you were hiring has joined. Close the job if you’re done.</p>}
      {(state === "OPEN" || state === "PAUSED") && closesOn(o) <= addDays(today, 30) && <p className={NOTE}>Nothing has happened here for 11 months, so this job closes by itself on {showDay(closesOn(o))}. To keep it, save its details again.</p>}
      {silent.length > 0 && (
        <div className={NOTE}>
          <p>{silent.length === 1 ? "One person hasn’t" : `${silent.length} people haven’t`} had an answer. You can tell them all now: they’ll see “Not going ahead” on their status page. To undo it, open the job again.</p>
          <ActionForm action={answerEveryone} className="mt-3">
            <input type="hidden" name="id" value={o.id} />
            <Submit className="btn-outline btn-sm" confirm={`Turn down ${silent.length === 1 ? "this person" : `all ${silent.length}`} as “Place filled”?`}>Turn down as place filled</Submit>
          </ActionForm>
        </div>
      )}
      {state === "OPEN" && (
        <Card title="Share this job" className="mb-6">
          <p className="mb-3 text-sm text-ink-500">Copy the address for each place you post it, and you’ll see where people came from.</p>
          <div className="flex flex-wrap gap-2">
            <CopyLink url={address} label="Our site" copied="Address copied" />
            {Object.entries(SOURCES).map(([k, v]) => <CopyLink key={k} url={`${address}?from=${k}`} label={v} copied="Address copied" />)}
          </div>
        </Card>
      )}
      <Tabs items={[{ href: `${here}?tab=applicants`, label: tab }, { href: `/console/drives/${o.driveId}`, label: "Rounds and results" }, { href: `${here}?tab=details`, label: "Details" }]} active={details ? "Details" : tab} />
      {details ? <Card title="Details"><OpeningForm o={o} /></Card> : <List x={filterFrom(o.id, s)} page={pageOf(s.page)} state={state} />}
    </>
  );
}

async function List({ x, page, state }: { x: Filter; page: number; state: OpeningState }) {
  const { rows, total, stages, sources } = await listApplicants({ ...x, page });
  const here = `/console/openings/${x.openingId}`;
  const filter = { ...(x.q && { q: x.q }), ...(x.stage !== "all" && { stage: x.stage }), ...(x.source !== "all" && { source: x.source }) };
  const filtered = Object.keys(filter).length > 0;
  const add = (state === "OPEN" || state === "PAUSED") && <Link href={`${here}/add`} className="btn-outline">Add someone</Link>;
  if (!filtered && !total) return <Empty title="Nobody has applied yet" body={state === "OPEN" ? "Share the job’s address, or add someone yourself." : "Open the job to take applications."} action={add || undefined} />;
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-2">
        <form role="search" className="flex min-w-0 flex-1 basis-full flex-wrap items-end gap-2 lg:basis-auto">
          <input type="hidden" name="tab" value="applicants" />
          <label className="block min-w-0 flex-1 basis-56"><span className="label">Search</span><input key={x.q} name="q" type="search" defaultValue={x.q} className="input" placeholder="Name, email or phone" maxLength={120} /></label>
          <label className="block"><span className="label">Stage</span>
            <select key={x.stage} name="stage" defaultValue={x.stage} className="input"><option value="all">All</option>{STAGES.map((v) => <option key={v} value={v}>{STAGE_LABEL[v]} ({stages[v] ?? 0})</option>)}</select>
          </label>
          <label className="block"><span className="label">Source</span>
            <select key={x.source} name="source" defaultValue={x.source} className="input"><option value="all">All</option>{sources.map((v) => <option key={v} value={v}>{v}</option>)}</select>
          </label>
          <button className="btn-dark">Show</button>
        </form>
        {add}
        <a href={`/api/export/applicants/${x.openingId}?${new URLSearchParams(filter)}`} download className="btn-ghost">Download list</a>
      </div>
      {rows.length === 0 ? <Empty title="Nobody matches" body="Try another name, stage or source." action={<Link href={`${here}?tab=applicants`} className="btn-outline">Show everyone</Link>} /> : (
        <Card pad={false}>
          <Applicants key={JSON.stringify([filter, page])} openingId={x.openingId} closed={state === "CLOSED"} rows={rows.map((r) => ({
            id: r.id, name: r.name, contact: [r.email, r.phone].filter(Boolean).join(" · "), on: fmtDate(r.createdAt, false), source: r.source, stage: r.stage, reason: r.reason && REASONS[r.reason],
            stopped: r.stage === "NOT_GOING_AHEAD" && !!r.reason, moved: !!r.userId, applied: r.applied, twin: r.twin?.name ?? null,
          }))} />
        </Card>
      )}
      <Pager page={page} total={total} size={AT_ONCE} link={(p) => `${here}?${new URLSearchParams({ tab: "applicants", ...filter, page: String(p) })}`} />
    </>
  );
}
