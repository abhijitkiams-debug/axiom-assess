import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { isHiringAdmin, MANDATE_ROLES } from "@/lib/access";
import { requireAccess } from "@/lib/auth";
import { fromField } from "@/lib/candidates/profile";
import { listed } from "@/lib/field/details";
import { noNewCases } from "@/lib/field/due";
import { listExceptions, mayAsk } from "@/lib/field/exceptions";
import { fieldLists } from "@/lib/field/lists";
import { mandateFor } from "@/lib/field/mandates";
import { papersOf } from "@/lib/field/papers";
import { personFor, readsSalary, type OnePerson } from "@/lib/field/people";
import { worksField } from "@/lib/field/reach";
import { stageName } from "@/lib/field/stage";
import { REASONS } from "@/lib/openings/state";
import { companyToday, viewerFor } from "@/lib/people/access";
import { endOf } from "@/lib/field/visits";
import { showDay } from "@/lib/people/fields";
import AskedPapers from "@/components/AskedPapers";
import ExceptionRows from "@/components/ExceptionRows";
import CandidateProfile from "@/components/CandidateProfile";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import PersonForm, { LastSalary } from "@/components/PersonForm";
import { Badge, Card, Facts, Field, fmtDate } from "@/components/ui";
import { askFor, dropVisit, keepVisit, passPerson, refusePerson, replacePerson } from "../../../mandate-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Person" };

/** One person in a mandate (field-hiring FR-A5 to FR-A11). A recruiter sees where they stand; ratings, notes and amounts stay with HR. */
export default async function Person({ params, searchParams: s }: { params: { id: string; person: string }; searchParams: { saved?: string } }) {
  const u = await requireAccess("FIELD", "SEE", ...MANDATE_ROLES), today = await companyToday(), hr = isHiringAdmin(u), works = worksField(u);
  const [m, p] = await Promise.all([mandateFor(u, params.id, today), personFor(u, params.id, params.person, today)]);
  if (!m || !p) notFound();
  const [exceptions, items, end, papers, stopped] = await Promise.all([listExceptions(u, today, p.id), fieldLists(), hr ? viewerFor(u).then((v) => endOf(v, p.id)) : null, papersOf(u, p.id), noNewCases([p.id], today)]), out = p.stage === "OUT", asks = out || !works ? [] : mayAsk(p);
  const on = (kind: string, now: string | null = null) => items.filter((i) => i.kind === kind && (!i.off || i.id === now)).map(({ id, name }) => ({ id, name }));
  const { name, phone, email, stateId, city, birthDate, education, dra, draNumber, monthsAll, monthsCollections, lastOrg, lastOrgType, experience, hasSalary, agencyId } = p;
  // Who doesn't work on the mandate sees how to reach them and where they are, and no more.
  const all = works && !out, needs = p.required.length, person = fromField({ name, phone, email, place: [city, p.state].filter(Boolean).join(", ") || null, months: all ? monthsAll : null, last: all ? lastOrg : null, share: needs ? Math.round((100 * (needs - p.missing.length)) / needs) : 100 });
  return (
    <>
      <p className="kicker mb-4"><Link href={`/console/mandates/${m.id}`} className="hover:underline">{m.lender}, {m.city}</Link></p>
      {s.saved === "1" && <p role="status" className="mb-6 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Saved.</p>}
      {p.missing.length > 0 && !out && <p className="mb-6 rounded-lg bg-amber-50 px-3 py-2 text-sm text-ink-900">Needed before round 1: {listed(p.missing)}.</p>}
      {!p.inRounds && !p.missing.length && !out && <p className="mb-6 rounded-lg bg-amber-50 px-3 py-2 text-sm text-ink-900">Nothing more is needed, but they aren’t in round 1 yet. {!works ? "Whoever works on the mandate moves them." : m.status === "OPEN" ? "Press Save to move them, or to see what is in the way." : m.status === "HOLD" ? "The mandate is on hold. Press Save once it is open again." : `The mandate is ${m.status.toLowerCase()}.`}</p>}
      <CandidateProfile p={person}
        under={<><span className="min-w-0 break-words">{p.withdrew ? "They withdrew." : out ? `Out${p.reason ? `: ${REASONS[p.reason].toLowerCase()}` : ""}. ${p.note ?? ""}` : `${stageName(p.stage, p.round?.title ?? null)} since ${showDay(p.since)}.`}</span>{stopped.size > 0 && <Badge tone="red">No new cases: verification expired</Badge>}{p.lateBy > 0 && <Badge tone="red">{p.lateBy} {p.lateBy === 1 ? "day" : "days"} late</Badge>}</>}
        main={<>
          {papers && <AskedPapers p={papers} today={today} />}
          {works && !out && <PersonForm mandateId={m.id} id={p.id} was={{ name, phone, email, stateId, city, birthDate, education, dra, draNumber, monthsAll, monthsCollections, lastOrg, lastOrgType, experience, hasSalary, agencyId }}
              required={p.required} states={on("STATE", stateId)} agencies={on("AGENCY", agencyId)} cities={[...new Set(on("CITY").map((c) => c.name))]} nameFixed={p.inRounds && !hr} inRounds={p.inRounds} />}
        </>}
        side={<>
          {end?.state === "JOINED" && end.joinedOn && <Visit id={p.id} name={p.name} end={end} today={today} />}
          {end && (end.mayReplace || end.replaced) && (
            <Card title="Backed out">
              {end.replaced ? <p className="text-sm text-ink-700">Their place was opened again for someone else.</p> : <><p className="mb-4 text-sm text-ink-700">Replacing them opens their place again. The mandate still asks for the same number of people.</p><ActionButton action={replacePerson.bind(null, p.id)} className="btn-primary" confirm={`Open ${p.name}’s place again?`}>Replace them</ActionButton></>}
            </Card>
          )}
          {works && !out && p.stage !== "FIRST_VISIT" && p.stage !== "DONE" && <Decide mandateId={m.id} p={p} open={m.status === "OPEN"} />}
          {p.inRounds && <Card title="Rounds" pad={false}><ol className="divide-y divide-ink-100">{p.rounds.map((q) => <Round key={q.id} q={q} />)}</ol></Card>}
          <Card title="About them">
            <Facts rows={[["Brought by", p.broughtBy], ["Added", fmtDate(p.addedOn, false)], ["Age", p.age], ...(readsSalary(u) && hasSalary ? [["Last salary", <LastSalary key={Date.now()/* hidden again after every save, which may have replaced it */} mandateId={m.id} id={p.id} />] as [string, ReactNode]] : [])]} />
            {hr && p.inRounds && <p className="mt-4 text-sm"><Link href={`/console/openings/${p.openingId}/${p.id}`} className="font-semibold text-brand-700 hover:underline">Scorecards, notes and the offer</Link></p>}
            {papers && end?.state === "JOINED" && (!end.lastDay || end.lastDay >= today) && <p className="mt-2 text-sm"><Link href={`/console/packs?pick=person:${p.id}`} className="font-semibold text-brand-700 hover:underline">Audit pack of their papers</Link></p>}
            {end && <p className="mt-2 text-sm"><Link href={`/console/offers/${end.offerId}`} className="font-semibold text-brand-700 hover:underline">Open their offer</Link></p>}
          </Card>
          {(asks.length > 0 || !!exceptions?.length) && (
            <Card title="Exceptions" pad={false}>
              {!!exceptions?.length && <ExceptionRows rows={exceptions} reader={u.id} hr={hr} today={today} />}
              {asks.length > 0 && (
                <div className="border-t border-ink-100 p-5 first:border-t-0">
                  <ActionForm action={askFor} className="space-y-3">
                    <input type="hidden" name="mandateId" value={m.id} /><input type="hidden" name="id" value={p.id} />
                    <Field label="Ask for"><select name="rule" className="input" required defaultValue=""><option value="">Choose</option>{asks.map((a) => <option key={a.rule} value={a.rule}>{a.label}</option>)}</select></Field>
                    <Field label="Why"><textarea name="why" className="input min-h-20" required maxLength={500} /></Field>
                    <Submit className="btn-outline">Ask HR</Submit>
                  </ActionForm>
                </div>
              )}
            </Card>
          )}
        </>} />
    </>
  );
}

/** Their first visit or call, which is what fills the place. */
function Visit({ id, name, end, today }: { id: string; name: string; end: NonNullable<Awaited<ReturnType<typeof endOf>>>; today: string }) {
  if (end.replaced) return end.visited && <Card title="First visit"><Facts rows={[["Day", showDay(end.visited)], ["Case number", end.caseNumber]]} /></Card>;
  return (
    <Card title="First visit">
      <ActionForm action={keepVisit} className="space-y-3">
        <input type="hidden" name="id" value={id} />
        <p className="text-sm text-ink-700">{end.visited ? "Recorded. It fills their place. Correct it here if it’s wrong." : `${name} joined on ${showDay(end.joinedOn)}. Their first visit or call fills the place.`}</p>
        <Field label="Day"><input name="on" type="date" className="input" defaultValue={end.visited ?? ""} min={end.joinedOn ?? undefined} max={end.lastDay && end.lastDay < today ? end.lastDay : today} required /></Field>
        <Field label="Case number"><input name="caseNumber" className="input" maxLength={60} defaultValue={end.caseNumber ?? ""} autoComplete="off" required /></Field>
        <Submit>{end.visited ? "Save" : "Record first visit"}</Submit>
      </ActionForm>
      {end.visited && <div className="mt-3"><ActionButton action={dropVisit.bind(null, id)} className="btn-ghost btn-sm" confirm="Remove this first visit? Their place counts as not filled again.">Remove</ActionButton></div>}
    </Card>
  );
}

const Round = ({ q }: { q: OnePerson["rounds"][number] }) => (
  <li className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 px-5 py-3 text-sm">
    <span className="min-w-0"><span className="block break-words font-semibold text-ink-900">{q.title}</span><span className="text-ink-500">{q.startsAt ? `${fmtDate(q.startsAt)}${q.agreed ? "" : ", not confirmed yet"}` : "No time yet"}{q.proof && q.startsAt && `. ${q.picture ? "Picture added" : "No picture yet"}`}</span></span>
    {q.result && (q.result === "PASS" || q.result === "SHORTLISTED" ? <Badge tone="green">Passed</Badge> : <Badge tone="red">Turned down</Badge>)}
  </li>
);

function Decide({ mandateId, p, open }: { mandateId: string; p: OnePerson; open: boolean }) {
  const r = p.stage === "ROUND" ? p.round : null, needsPicture = !!r?.proof && !r.picture && !p.excepted.includes(`PICTURE:${r.id}`);
  return (
    <Card title="Decide">
      <div className="space-y-5">
        {r && open && (needsPicture ? <p className="text-sm text-ink-700">{r.title} needs a picture of the interview before they can pass. The interviewer adds it, or HR.</p>
          : <ActionButton action={passPerson.bind(null, mandateId, p.id)} className="btn-primary" confirm={`Pass ${p.name} in ${r.title}?`}>Pass in {r.title}</ActionButton>)}
        <ActionForm action={refusePerson} className="space-y-3">
          <input type="hidden" name="mandateId" value={mandateId} /><input type="hidden" name="id" value={p.id} />
          <Field label="Reason"><select name="reason" className="input" required defaultValue=""><option value="">Choose</option>{Object.entries(REASONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="Note (optional)" hint="Only HR sees it."><input name="note" className="input" maxLength={500} autoComplete="off" /></Field>
          <Submit className="btn-outline" confirm={`Turn ${p.name} down?`}>Turn down</Submit>
        </ActionForm>
      </div>
    </Card>
  );
}
