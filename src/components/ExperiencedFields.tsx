"use client";
import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { addCandidate } from "@/app/console/candidate-actions";
import type { Told } from "@/lib/candidates/already";
import type { Facts } from "@/lib/candidates/facts";
import { ActionForm, Submit } from "./forms";
import Link from "./Link";
import { Field } from "./ui";

type Values = Facts & { name: string; email: string | null; phone: string | null; source: string; link: string | null; note: string | null; file: { name: string } | null };

/** What one fills in for somebody with experience (experienced-candidates FR-3, FR-4): when adding them, in a job or not, and when correcting it. */
export function ExperiencedFields({ x }: { x?: Values }) {
  return (
    <>
      <Field label="Name"><input name="name" className="input" required maxLength={120} autoComplete="off" defaultValue={x?.name} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Email" hint="An email or a phone number is enough. They need an email before round 1."><input name="email" type="email" className="input" maxLength={200} autoComplete="off" defaultValue={x?.email ?? ""} /></Field>
        <Field label="Phone"><input name="phone" type="tel" className="input" maxLength={40} autoComplete="off" defaultValue={x?.phone ?? ""} /></Field>
      </div>
      <Field label="How they came to you" hint="Such as “Walked in” or an agency’s name."><input name="source" className="input" required maxLength={60} defaultValue={x?.source} /></Field>
      <fieldset className="grid gap-4 border-t border-ink-100 pt-5 sm:grid-cols-2">
        <legend className="float-left w-full text-sm font-semibold text-ink-800 sm:col-span-2">Their experience, if you know it</legend>
        <Field label="Current title"><input name="title" className="input" maxLength={120} autoComplete="off" defaultValue={x?.title ?? ""} /></Field>
        <Field label="Current company"><input name="company" className="input" maxLength={120} autoComplete="off" defaultValue={x?.company ?? ""} /></Field>
        <Field label="Years of experience" hint="Such as 6.5"><input name="years" className="input" inputMode="decimal" maxLength={40} autoComplete="off" defaultValue={x?.years ?? ""} /></Field>
        <Field label="Notice period, in days" hint="0 if they can join at once"><input name="noticeDays" className="input" inputMode="numeric" maxLength={40} autoComplete="off" defaultValue={x?.noticeDays ?? ""} /></Field>
        <Field label="Current city"><input name="city" className="input" maxLength={120} autoComplete="off" defaultValue={x?.city ?? ""} /></Field>
      </fieldset>
      <div className="space-y-4 border-t border-ink-100 pt-5">
        <Field label={x?.file ? "Replace their resume (optional)" : "Resume (optional)"} hint={`PDF or Word (.docx), up to 5 MB.${x?.file ? ` Now: ${x.file.name}` : ""}`}><input name="file" type="file" className="input" accept=".pdf,.doc,.docx,application/pdf" /></Field>
        <Field label="A link (optional)" hint="Such as their LinkedIn page."><input name="link" className="input" inputMode="url" maxLength={300} defaultValue={x?.link ?? ""} /></Field>
        <Field label="Note (optional)"><textarea name="note" className="input" rows={3} maxLength={2000} defaultValue={x?.note ?? ""} /></Field>
      </div>
    </>
  );
}

function Anyway() {
  const { pending } = useFormStatus();
  return <button className="btn-outline btn-sm" name="anyway" value="yes" disabled={pending}>{pending ? "Adding…" : "Add anyway"}</button>;
}

/** What is already here, as this reader may know it (BR-2). HR decides: a family may share a phone. */
function MaybeHere({ told }: { told: Told[] }) {
  const known = told.filter((t) => t.text);
  return (
    <div role="alert" className="space-y-3 rounded-lg bg-amber-50 p-4 text-sm text-amber-800">
      {known.length === 0 ? <p>These details are already in use here.</p> : (
        <>
          <p className="font-semibold">This may be</p>
          <ul className="space-y-1">{known.map((t) => <li key={`${t.text} ${t.href}`} className="break-words">{t.href ? <Link href={t.href} target="_blank" className="font-semibold underline">{t.text}</Link> : t.text}</li>)}</ul>
        </>
      )}
      <p>Nothing is saved yet.</p>
      <Anyway />
    </div>
  );
}

/** `formKey` is new for each opened form, so pressing twice adds one. The children choose the job. */
export function AddExperienced({ formKey, children }: { formKey: string; children: ReactNode }) {
  return (
    <ActionForm action={addCandidate} render={(s) => { const told = (s?.data as { told?: Told[] } | undefined)?.told; return told && <MaybeHere told={told} />; }}>
      <input type="hidden" name="key" value={formKey} />
      <div className="space-y-5">
        <ExperiencedFields />
        {children}
        <Agreed who="They" />
        <Submit pending="Adding…">Add</Submit>
      </div>
    </ActionForm>
  );
}

/** What they agreed to is kept in the same words (CONSENT in lib/candidates/prospects.ts). */
export const Agreed = ({ who }: { who: string }) => (
  <label className="flex items-start gap-3 text-sm text-ink-700"><input type="checkbox" name="agreed" value="yes" required className="mt-0.5 h-4 w-4 shrink-0 accent-brand-600" /><span>{who} agreed to being considered for jobs here and to us keeping these details. If they don’t join, it is all deleted: within 12 months of the job closing, or 12 months from today if they have no job yet.</span></label>
);

/** "No job yet" is the last choice, for whoever has every opening. */
export const JobChoice = ({ jobs, none, chosen = "" }: { jobs: { id: string; title: string }[]; none: boolean; chosen?: string }) => (
  <Field label="Job"><select name="openingId" className="input" required defaultValue={chosen}><option value="">Choose a job</option>{jobs.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}{none && <option value="none">No job yet</option>}</select></Field>
);
