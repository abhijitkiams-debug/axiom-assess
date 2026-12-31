"use client";
import Link from "next/link";
import { Fragment, useEffect, useState, useTransition, type ReactNode } from "react";
import { useFormState } from "react-dom";
import { keepPerson, showSalary, type PersonAnswer } from "@/app/console/mandate-actions";
import { DETAIL_LABEL, DRA, EDUCATION, EXPERIENCE, ORG_TYPE, type DetailKey, type Details } from "@/lib/field/details";
import CopyLink from "./CopyLink";
import { Notice, Submit } from "./forms";
import { Card, Field } from "./ui";

type Named = { id: string; name: string };
const EMPTY: Details & { agencyId: string | null } = { name: "", phone: null, email: null, stateId: null, city: null, birthDate: null, education: null, dra: null, draNumber: null, monthsAll: null, monthsCollections: null, lastOrg: null, lastOrgType: null, experience: null, hasSalary: false, agencyId: null };
const years = (months: number | null) => (months === null ? "" : String(+(months / 12).toFixed(2)));
const Choice = ({ name, of, now }: { name: string; of: Record<string, string>; now: string | null }) => <select name={name} className="input" defaultValue={now ?? ""}><option value="">Not known</option>{Object.entries(of).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>;

/** Someone in a mandate, saved as far as it is filled in (field-hiring FR-A5 to FR-A7). What is needed now stands first. `was` is missing for someone new. */
export default function PersonForm({ mandateId, id, was, required, states, agencies, cities, nameFixed, inRounds }: { inRounds?: boolean; mandateId: string; id?: string; was?: Details & { agencyId: string | null }; required: DetailKey[]; states: Named[]; agencies: Named[]; cities: string[]; nameFixed?: boolean }) {
  const [state, act] = useFormState(keepPerson, undefined);
  const said = (state?.data ?? {}) as PersonAnswer, x = was ?? EMPTY;
  const [dra, setDra] = useState(x.dra ?? "");
  const [key, setKey] = useState(""); // one for each new form, so pressing Save twice is one person
  useEffect(() => setKey(crypto.randomUUID()), []);
  const [made, setMade] = useState(id); // once saved it stays that person, also after a save that was refused
  useEffect(() => { if (said.id) setMade(said.id); }, [said.id]);
  const here = `/console/mandates/${mandateId}`;
  if (said.moved) return (
    <Card title={`${said.moved.name} is in the rounds`}>
      <div role="status" className="space-y-4">
        <p className="text-sm text-ink-700">Send them this now. It isn’t shown again.</p>
        <p className="break-words rounded-lg bg-ink-50 p-4 text-sm text-ink-900">{said.moved.message}</p>
        <div className="flex flex-wrap items-center gap-2">
          <CopyLink url={said.moved.message} label="Copy the message" copied="Message copied" />
          {/* A full load: this card, and the password with it, is gone for good. */}
          <a href={`${here}/${said.id}`} className="btn-outline btn-sm">Open their page</a>
          <a href={`${here}/new`} className="btn-ghost btn-sm">Add someone else</a>
        </div>
      </div>
    </Card>
  );

  const opt = (k: DetailKey) => (required.includes(k) ? "" : " (optional)");
  const inputs: Record<DetailKey, ReactNode> = {
    name: <Field label="Name"><input name="name" className="input" required maxLength={120} defaultValue={x.name} readOnly={nameFixed} autoComplete="off" /></Field>,
    phone: <Field label="Phone"><input name="phone" type="tel" inputMode="tel" className="input" maxLength={40} defaultValue={x.phone ?? ""} autoComplete="off" /></Field>,
    email: <Field label="Email" hint={nameFixed ? "In the rounds only HR can change the name and email." : "Their own. They sign in and sign the offer with it."}><input name="email" type="email" className="input" maxLength={200} defaultValue={x.email ?? ""} readOnly={nameFixed} autoComplete="off" autoCapitalize="none" /></Field>,
    state: <Field label={`State${opt("state")}`}><select name="stateId" className="input" defaultValue={x.stateId ?? ""}><option value="">Not known</option>{states.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>,
    city: <Field label={`City${opt("city")}`}><input name="city" className="input" maxLength={80} defaultValue={x.city ?? ""} list="cities" autoComplete="off" /></Field>,
    birthDate: <Field label={`Date of birth${opt("birthDate")}`}><input name="birthDate" type="date" className="input" defaultValue={x.birthDate ?? ""} /></Field>,
    education: <Field label={`Highest education${opt("education")}`}><Choice name="education" of={EDUCATION} now={x.education} /></Field>,
    dra: (
      <>
        <Field label={`DRA certificate${opt("dra")}`}><select name="dra" className="input" value={dra} onChange={(e) => setDra(e.target.value)}><option value="">Not known</option>{Object.entries(DRA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        {dra === "CERTIFIED" && <Field label="DRA number (optional)"><input name="draNumber" className="input" maxLength={40} defaultValue={x.draNumber ?? ""} autoComplete="off" /></Field>}
      </>
    ),
    monthsAll: <Field label={`Years of experience${opt("monthsAll")}`} hint="0 if this is their first job."><input name="yearsAll" type="number" inputMode="decimal" min={0} max={60} step="any" className="input" defaultValue={years(x.monthsAll)} /></Field>,
    monthsCollections: <Field label={`Years in collections${opt("monthsCollections")}`}><input name="yearsCollections" type="number" inputMode="decimal" min={0} max={60} step="any" className="input" defaultValue={years(x.monthsCollections)} /></Field>,
    lastOrg: (
      <>
        <Field label={`Last organisation${opt("lastOrg")}`}><input name="lastOrg" className="input" maxLength={120} defaultValue={x.lastOrg ?? ""} autoComplete="off" /></Field>
        <Field label={`Its type${opt("lastOrg")}`}><Choice name="lastOrgType" of={ORG_TYPE} now={x.lastOrgType} /></Field>
      </>
    ),
    salary: <Field label={`Last salary, in rupees a month${opt("salary")}`} hint={x.hasSalary ? "One is saved. Type here only to replace it." : "Only HR can read it once it is saved."}><input name="salary" inputMode="numeric" className="input" maxLength={12} placeholder={x.hasSalary ? "Saved" : undefined} autoComplete="off" /></Field>,
    experience: <Field label={`Main experience${opt("experience")}`}><Choice name="experience" of={EXPERIENCE} now={x.experience} /></Field>,
  };
  const all = Object.keys(DETAIL_LABEL) as DetailKey[], rest = all.filter((k) => !required.includes(k));
  const some = (keys: DetailKey[]) => keys.map((k) => <Fragment key={k}>{inputs[k]}</Fragment>);
  return (
    <form action={act} className="space-y-6">
      <input type="hidden" name="mandateId" value={mandateId} /><input type="hidden" name="key" value={key} /><input type="hidden" name="id" value={made ?? ""} />
      <datalist id="cities">{cities.map((c) => <option key={c} value={c} />)}</datalist>
      <Card title={inRounds ? "Details that are needed" : "Needed before round 1"}><div className="grid items-start gap-4 sm:grid-cols-2">{some(all.filter((k) => required.includes(k)))}</div></Card>
      {(rest.length > 0 || agencies.length > 0) && (
        <Card title="The rest">
          <div className="grid items-start gap-4 sm:grid-cols-2">
            {some(rest)}
            {agencies.length > 0 && <Field label="Came through an agency (optional)"><select name="agencyId" className="input" defaultValue={x.agencyId ?? ""}><option value="">No</option>{agencies.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>}
          </div>
        </Card>
      )}
      <div className="space-y-4">
        {!made && <Tick name="agreed">They agreed that we keep these details and consider them for this job.</Tick>}
        {!!said.known?.length && (
          <div role="alert" className="space-y-3 rounded-lg bg-amber-50 p-4 text-sm text-ink-900">
            <p className="break-words">Not saved yet. This phone is already with: {said.known.join("; ")}.</p>
            <Tick name="phoneOk">It is a family’s phone. Save them as someone else.</Tick>
          </div>
        )}
        <Notice state={state} />
        {said.account && <div className="rounded-lg bg-amber-50 p-4 text-sm text-ink-900"><Tick name="accountId" value={said.account.id} optional>{said.account.who} is the same person. Move them to round 1.</Tick></div>}
        <div className="flex flex-wrap items-center gap-2"><Submit>Save</Submit>{!id && <Link href={here} className="btn-ghost">Back to the mandate</Link>}</div>
        {!inRounds && <p className="text-sm text-ink-500">You can save it half filled. The save that brings the last detail needed moves them to round 1.</p>}
      </div>
    </form>
  );
}
const Tick = ({ name, value = "yes", optional, children }: { name: string; value?: string; optional?: boolean; children: ReactNode }) => (
  <label className="flex items-start gap-3 text-sm text-ink-900"><input type="checkbox" name={name} value={value} required={!optional} className="mt-0.5 h-4 w-4 shrink-0 accent-brand-600" /><span className="min-w-0 break-words">{children}</span></label>
);

/** For HR. Each opening is written down before it is shown. */
export function LastSalary({ mandateId, id }: { mandateId: string; id: string }) {
  const [said, setSaid] = useState<string>(), [pending, start] = useTransition();
  return said !== undefined ? <span role="status">{said}</span> : (
    <button type="button" className="btn-outline btn-sm" disabled={pending} onClick={() => start(async () => {
      const r = await showSalary(mandateId, id);
      setSaid(r?.error ?? (r?.data ? `₹${Number(r.data).toLocaleString("en-IN")} a month` : "None is saved."));
    })}>{pending ? "Opening…" : "Show it"}</button>
  );
}
