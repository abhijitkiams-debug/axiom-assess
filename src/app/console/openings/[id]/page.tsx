import Link from "next/link";
import { notFound } from "next/navigation";
import { HIRING_ROLES, manages, sees } from "@/lib/access";
import { requireAccess } from "@/lib/auth";
import { formOf, KIND_LABEL, NOTICE_LABEL, WORK_MODES, type Kind } from "@/lib/candidates/form";
import { settingsOf } from "@/lib/candidates/told";
import { companyId, prisma } from "@/lib/db";
import { AT_ONCE, filterFrom, listApplicants, NOTICE_MOST, type Filter } from "@/lib/openings/applicants";
import { tick } from "@/lib/modules";
import { closesOn } from "@/lib/openings/cleanup";
import { unanswered } from "@/lib/openings/deciding";
import { numbersFor, stepsOf } from "@/lib/openings/numbers";
import { allFilled, filled, onPlan, openingFor, placesFilled, takesApplications } from "@/lib/openings/openings";
import { reachesOpening, startsOpenings } from "@/lib/openings/reach";
import { asksFor } from "@/lib/openings/search";
import { OPENING_LABEL, OPENING_TONE, REASONS, SOURCES, STAGE_LABEL, STAGES, type OpeningState } from "@/lib/openings/state";
import { companyToday } from "@/lib/people/access";
import { addDays, showDay, toDay } from "@/lib/people/fields";
import { openingChoices } from "@/lib/roles/users";
import type { SessionUser } from "@/lib/session";
import { getBaseUrl } from "@/lib/settings";
import { answerEveryone, moveOpening } from "../../opening-actions";
import { saveOpeningPeople } from "../../role-actions";
import Applicants from "@/components/Applicants";
import CopyLink from "@/components/CopyLink";
import OpeningForm from "@/components/OpeningForm";
import { ActionForm, Submit } from "@/components/forms";
import { Badge, Card, Empty, Facts, fmtDate, PageHeader, Pager, pageOf, Tabs } from "@/components/ui";

export const dynamic = "force-dynamic";

const NOTE = "mb-6 rounded-lg bg-amber-50 px-3 py-2 text-sm text-ink-900";

export default async function Opening({ params, searchParams: s }: { params: { id: string }; searchParams: { saved?: string; tab?: string; q?: string; stage?: string; source?: string; step?: string; reason?: string; page?: string } }) {
  const u = await requireAccess("OPENINGS", "SEE", ...HIRING_ROLES), edits = manages(u, "OPENINGS");
  const o = await openingFor(params.id);
  if (!o || !(await reachesOpening(u, o.id))) notFound();
  const state = o.state as OpeningState;
  const [today, base, company, silent] = await Promise.all([companyToday(), getBaseUrl(), prisma.company.findUniqueOrThrow({ where: { id: companyId() }, select: { slug: true } }), edits && state === "CLOSED" ? unanswered(o.id) : []]);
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
        subtitle={<><Badge tone={OPENING_TONE[state]}>{OPENING_LABEL[state]}</Badge><span className="ml-2">{[o.location?.name, `${o.places} ${o.places === 1 ? "place" : "places"}${o.mandate ? "" : `, ${placesFilled(o)} filled`}`, `${o._count.applications} ${o.mandate ? "added" : "applied"}`].filter(Boolean).join(" · ")}</span></>}
        actions={
          <>
            {o.mandate ? sees(u, "FIELD") && <Link href={`/console/mandates/${o.mandate.id}`} className="btn-ghost">The mandate</Link> : <Link href="/console/openings" className="btn-ghost">Openings</Link>}
            {edits && !o.mandate && state !== "CLOSED" && <Link href={`${here}/form`} className="btn-ghost">Application form</Link>}
            {state === "OPEN" && move("PAUSED", "Pause", "btn-outline")}
            {edits && (state === "OPEN" || state === "PAUSED") && (onPlan(o) ? <Link href={`${here}/close`} className="btn-outline">Close</Link> : move("CLOSED", "Close", "btn-outline", "Close this job? Nobody else can apply. Applications that lead nowhere are deleted 12 months from today."))}
            {state !== "OPEN" && move("OPEN", state === "DRAFT" ? "Open to applicants" : "Open again", "btn-primary")}
          </>
        }
      />
      {s.saved && <p role="status" className="mb-6 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Saved.</p>}
      {state === "OPEN" && !o.mandate && !filled(o) && !takesApplications(o, today) && <p className={NOTE}>The last day to apply has passed, so nobody can apply. Move that day to take more applications, or close the job.</p>}
      {state !== "CLOSED" && o.retired.length > 0 && <p className={NOTE}>Retired in Structure: {o.retired.join(", ")}. The job still shows it. Choose another under Details if that’s wrong.</p>}
      {edits && (state === "OPEN" || state === "PAUSED") && allFilled(o) && <p className={NOTE}>{filled(o) ? <>Every place is filled, so nobody can apply, and no new interview or offer starts. <Link href={`${here}/close`} className="font-semibold underline">Close the job</Link>, or add a place under Details.</> : "Everyone you were hiring has joined. Close the job if you’re done."}</p>}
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
      {state === "OPEN" && !o.mandate && (
        <Card title="Share this job" className="mb-6">
          <p className="mb-3 text-sm text-ink-500">Copy the address for each place you post it, and you’ll see where people came from.</p>
          <div className="flex flex-wrap gap-2">
            <CopyLink url={address} label="Our site" copied="Address copied" />
            {Object.entries(SOURCES).map(([k, v]) => <CopyLink key={k} url={`${address}?from=${k}`} label={v} copied="Address copied" />)}
          </div>
        </Card>
      )}
      <Tabs items={[{ href: `${here}?tab=applicants`, label: tab }, { href: `/console/drives/${o.driveId}`, label: "Rounds and results" }, { href: `${here}?tab=numbers`, label: "Numbers" }, { href: `${here}?tab=details`, label: "Details" }]} active={details ? "Details" : s.tab === "numbers" ? "Numbers" : tab} />
      {details ? <Card title="Details">{edits ? <OpeningForm o={o} /> : (
        <Facts rows={[["Job role", o.drive.role.name], ["Location", o.location?.name], ["Legal entity", o.entity?.name], ["Department", o.department?.name], ["Places to fill", o.places], ["Last day to apply", o.lastDay && showDay(toDay(o.lastDay))], ["Experience", asksFor({ ...o, takes: o.takes && KIND_LABEL[o.takes as Kind] })], ["Work mode", o.workMode && WORK_MODES[o.workMode as keyof typeof WORK_MODES]], ["Key skills", o.skills.join(", ")], ["Education", o.education], ["Pay shown", o.payShown], ["Description", o.description && <span className="whitespace-pre-wrap font-normal">{o.description}</span>]]} />
      )}</Card> : null}
      {details ? !o.mandate && startsOpenings(u) && <GivenTo id={o.id} me={u.id} /> : s.tab === "numbers" ? <Numbers id={o.id} /> : <List u={u} x={filterFrom(o.id, s)} page={pageOf(s.page)} state={state} mandateId={o.mandate?.id} />}
    </>
  );
}

/** Whose the job is, among those whose role works only the jobs given to them. Everyone else has it already, or never will. */
async function GivenTo({ id, me }: { id: string; me: string }) {
  const [given, choices] = await Promise.all([prisma.openingPerson.findMany({ where: { openingId: id }, select: { user: { select: { id: true, name: true, email: true } } } }), openingChoices()]);
  const has = given.map((g) => g.user), all = [...has, ...choices.filter((c) => !has.some((h) => h.id === c.id))].filter((p) => p.id !== me);
  if (!all.length) return null;
  return (
    <Card title="Given to" className="mt-6">
      <ActionForm action={saveOpeningPeople}>
        <input type="hidden" name="id" value={id} />
        <fieldset>
          <legend className="text-sm text-ink-500">These people open only the jobs you give them.</legend>
          <div className="mt-3 max-h-56 overflow-y-auto">
            {all.map((p) => <label key={p.id} className="flex items-center gap-2 py-1 text-sm"><input type="checkbox" name="person" value={p.id} defaultChecked={has.includes(p)} className="h-4 w-4 accent-brand-600" /><span>{p.name} <span className="text-ink-500">{p.email}</span></span></label>)}
          </div>
        </fieldset>
        <div className="mt-4"><Submit className="btn-outline">Save</Submit></div>
      </ActionForm>
    </Card>
  );
}

/** Every number opens the list it counts. */
async function Numbers({ id }: { id: string }) {
  const { steps, sources, reasons, days } = await numbersFor(id);
  if (!steps[0].total) return <Empty title="No numbers yet" body="They start with the first person who applies." />;
  const list = (n: number, what: string, q: Record<string, string>) => (
    <Link href={`/console/openings/${id}?${new URLSearchParams({ tab: "applicants", ...q })}`} aria-label={`${what}: ${n}`} className="font-semibold tabular-nums text-brand-700 hover:underline">{n}</Link>
  );
  const at = (step: string): Record<string, string> => (step ? { step } : {});
  return (
    <div className="space-y-6">
      <Card title="How far people got" pad={false}>
        <div className="overflow-x-auto">
          <table className="table">
            <thead><tr><th scope="col">Step</th><th scope="col">Everyone</th>{sources.map((x) => <th key={x} scope="col">{x}</th>)}</tr></thead>
            <tbody>
              {steps.map((x) => (
                <tr key={x.step}>
                  <th scope="row" className="text-left font-medium">{x.label}</th>
                  <td>{list(x.total, x.label, at(x.step))}</td>
                  {sources.map((source) => <td key={source}>{list(x.by[source] ?? 0, `${x.label}, ${source}`, { ...at(x.step), source })}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <div className="grid gap-6 md:grid-cols-2">
        <Card title="From opening to a yes">
          {days ? <p className="text-sm text-ink-700"><span className="block font-display text-3xl font-semibold text-ink-900">{days.median} {days.median === 1 ? "day" : "days"}</span>{days.people === 1 ? "For the one person who accepted." : `The middle one of the ${days.people} people who accepted.`}</p> : <p className="text-sm text-ink-500">Nobody has accepted an offer yet.</p>}
        </Card>
        <Card title="Why people were turned down">
          {reasons.length ? <ul className="space-y-2 text-sm">{reasons.map((r) => <li key={r.reason} className="flex justify-between gap-4"><span>{REASONS[r.reason]}</span>{list(r.n, REASONS[r.reason], { reason: r.reason })}</li>)}</ul> : <p className="text-sm text-ink-500">Nobody has been turned down.</p>}
        </Card>
      </div>
    </div>
  );
}

const Told = ({ name, label, now, of }: { name: string; label: string; now?: string; of: [string, string][] }) => (
  <label className="block min-w-0"><span className="label break-words">{label}</span><select name={name} defaultValue={now ?? ""} className="input"><option value="">Any</option>{of.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
);

async function List({ u, x, page, state, mandateId }: { u: SessionUser; x: Filter; page: number; state: OpeningState; mandateId?: string }) {
  const [{ rows, total, stages, sources }, steps, settings] = await Promise.all([listApplicants({ ...x, page }), x.step ? stepsOf(x.openingId) : [], mandateId ? [] : settingsOf(x.openingId)]);
  const told = x.told ?? {}, questions = formOf(settings, { id: x.openingId, takes: null }).questions.flatMap((q) => (q.kind === "YESNO" ? [{ ...q, choices: ["yes", "no"] }] : q.kind === "ONE" || q.kind === "MANY" ? [q] : []));
  const here = `/console/openings/${x.openingId}`;
  const from = { ...(x.step && { step: x.step }), ...(x.reason && { reason: x.reason }) }; // a number on the Numbers tab
  const only = [x.step && (steps.find((v) => v.step === x.step)?.label ?? "A round that was removed"), x.reason && `Turned down: ${REASONS[x.reason]}`].filter(Boolean).join(" · ");
  const filter = { ...from, ...(x.q && { q: x.q }), ...(x.stage !== "all" && { stage: x.stage }), ...(x.source !== "all" && { source: x.source }), ...told };
  const filtered = Object.keys(filter).length > 0;
  const add = manages(u, mandateId ? "FIELD" : "OPENINGS") && (state === "OPEN" || (state === "PAUSED" && !mandateId)) && <Link href={mandateId ? `/console/mandates/${mandateId}/new` : `${here}/add`} className="btn-outline">Add someone</Link>;
  if (!filtered && !total) return <Empty title={mandateId ? "Nobody has been added yet" : "Nobody has applied yet"} body={mandateId ? "Recruiters add people on the mandate’s page." : state === "OPEN" ? "Share the job’s address, or add someone yourself." : "Open the job to take applications."} action={add || undefined} />;
  return (
    <>
      {only && <p className="mb-4 text-sm text-ink-700">Showing only <strong className="font-semibold text-ink-900">{only}</strong>. <Link href={`${here}?tab=applicants`} className="font-medium text-brand-700 hover:underline">Show everyone</Link></p>}
      <div className="mb-4 flex flex-wrap items-end gap-2">
        <form role="search" className="flex min-w-0 flex-1 basis-full flex-wrap items-end gap-2 lg:basis-auto">
          <input type="hidden" name="tab" value="applicants" />
          {Object.entries(from).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          <label className="block min-w-0 flex-1 basis-56"><span className="label">Search</span><input key={x.q} name="q" type="search" defaultValue={x.q} className="input" placeholder="Name, email or phone" maxLength={120} /></label>
          <label className="block"><span className="label">Stage</span>
            <select key={x.stage} name="stage" defaultValue={x.stage} className="input"><option value="all">All</option>{STAGES.map((v) => <option key={v} value={v}>{STAGE_LABEL[v]} ({stages[v] ?? 0})</option>)}</select>
          </label>
          <label className="block"><span className="label">Source</span>
            <select key={x.source} name="source" defaultValue={x.source} className="input"><option value="all">All</option>{sources.map((v) => <option key={v} value={v}>{v}</option>)}</select>
          </label>
          <button className="btn-dark">Show</button>
          {!mandateId && (
            <details key={JSON.stringify(told)} className="basis-full" open={Object.keys(told).length > 0}>
              <summary className="w-fit cursor-pointer rounded-lg py-1 text-sm font-semibold text-brand-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400">More filters{Object.keys(told).length > 0 && ` (${Object.keys(told).length})`}</summary>
              <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <Told name="kind" label="Fresher or experienced" now={told.kind} of={Object.entries(KIND_LABEL)} />
                <label className="block"><span className="label">Years of experience, at least</span><input name="years" type="number" min={0} max={60} defaultValue={told.years} className="input" /></label>
                <Told name="notice" label="Notice period, at most" now={told.notice} of={NOTICE_MOST.map((d) => [d, NOTICE_LABEL[d as keyof typeof NOTICE_LABEL]])} />
                <label className="block"><span className="label">Current city</span><input name="city" defaultValue={told.city} className="input" maxLength={120} /></label>
                <label className="block"><span className="label">Skill</span><input name="skill" defaultValue={told.skill} className="input" maxLength={60} /></label>
                {questions.map((q) => <Told key={q.key} name={`a_${q.key}`} label={q.words} now={told[`a_${q.key}`]} of={q.choices.map((c) => [c, q.kind === "YESNO" ? (c === "yes" ? "Yes" : "No") : c])} />)}
              </div>
              {/* An answer to a question that was retired since still holds, and can be taken off. */}
              {Object.entries(told).filter(([k]) => k.startsWith("a_") && !questions.some((q) => `a_${q.key}` === k)).map(([k, v]) => <label key={k} className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" name={k} value={v} defaultChecked className="h-4 w-4 accent-brand-600" />Said “{v}” to a question you no longer ask</label>)}
            </details>
          )}
        </form>
        {add}
        {tick(u, "DOWNLOADS") && <a href={`/api/export/applicants/${x.openingId}?${new URLSearchParams(filter)}`} download className="btn-ghost">Download list</a>}
      </div>
      {rows.length === 0 ? <Empty title="Nobody matches" body="Try another name, or take a filter off." action={<Link href={`${here}?tab=applicants`} className="btn-outline">Show everyone</Link>} /> : (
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
