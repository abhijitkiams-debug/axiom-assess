"use client";
// Landing page "Run a free pilot" form (specs/features/landing-pilot FR-7).
import { useFormState } from "react-dom";
import { Submit } from "@/components/forms";
import { submitPilotRequest, type PilotState } from "@/app/pilot-actions";
import { ORG_LABEL, ORG_TYPES } from "@/lib/pilot";

export default function PilotForm() {
  const [state, action] = useFormState<PilotState, FormData>(submitPilotRequest, undefined);

  if (state?.ok) {
    return (
      <div className="card p-10 text-center" role="status">
        <p className="font-display text-3xl font-semibold">Thank you, {state.name}.</p>
        <p className="mt-3 text-ink-500">We have your request. We’ll be in touch.</p>
      </div>
    );
  }

  const v = state && !state.ok ? state.values : {};
  const err = state && !state.ok ? state.errors ?? {} : {};
  const field = (name: keyof typeof err, label: string, input: React.ReactNode) => (
    <div>
      <label className="label" htmlFor={`p-${name}`}>{label}</label>
      {input}
      {err[name] && <p id={`p-${name}-err`} className="mt-1.5 text-sm text-rose-700">{err[name]}</p>}
    </div>
  );
  const a11y = (name: keyof typeof err) => ({ id: `p-${name}`, name, "aria-invalid": !!err[name] || undefined, "aria-describedby": err[name] ? `p-${name}-err` : undefined });

  return (
    <form action={action} className="card space-y-5 p-6 md:p-8" noValidate>
      <div className="grid gap-5 sm:grid-cols-2">
        {field("name", "Your name", <input {...a11y("name")} className="input" autoComplete="name" defaultValue={v.name} required maxLength={100} />)}
        {field("email", "Work email", <input {...a11y("email")} className="input" type="email" autoComplete="email" defaultValue={v.email} required maxLength={200} />)}
        {field("organisation", "Organisation", <input {...a11y("organisation")} className="input" autoComplete="organization" defaultValue={v.organisation} required maxLength={150} />)}
        {field("orgType", "You are a", (
          <select {...a11y("orgType")} className="input" defaultValue={v.orgType ?? ""} required>
            <option value="" disabled>Choose one</option>
            {ORG_TYPES.map((t) => <option key={t} value={t}>{ORG_LABEL[t]}</option>)}
          </select>
        ))}
      </div>
      {field("size", "How many people, roughly (optional)", <input {...a11y("size")} className="input" placeholder="e.g. 200 graduates" defaultValue={v.size} maxLength={50} />)}
      {field("note", "Anything we should know (optional)", <textarea {...a11y("note")} className="input" rows={3} defaultValue={v.note} maxLength={1000} />)}
      {/* Honeypot: hidden from people and screen readers; bots fill it. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor="p-website">Website</label>
        <input id="p-website" name="website" tabIndex={-1} autoComplete="off" />
      </div>
      {state && !state.ok && state.error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{state.error}</p>}
      <Submit className="btn-primary w-full py-3.5 text-base" pending="Sending…">Request my free pilot</Submit>
    </form>
  );
}
