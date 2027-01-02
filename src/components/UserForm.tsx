"use client";
import Link from "next/link";
import { useState } from "react";
import type { ActionResult } from "@/app/console/actions";
import { saveStaffUser } from "@/app/console/role-actions";
import { opensOf, TICKS, type Levels, type Tick } from "@/lib/modules";
import { asksOf } from "@/lib/roles/fixed";
import type { findUser } from "@/lib/roles/users";
import { ActionForm, OnSaved, Submit } from "./forms";
import { Card, Field } from "./ui";

export type RoleChoice = { value: string; name: string; made: boolean; opens?: string; levels?: Levels; ticks?: Tick[] };
const focus = (e: HTMLElement | null) => e?.focus(); // the button they pressed is gone
type Item = { id: string; name: string };
type Saved = NonNullable<Awaited<ReturnType<typeof findUser>>>;

/** Name, role, and only the questions that role needs. Beside it what it opens, from the list the server asks. */
export default function UserForm({ user, roles, organisations, entities, locations }: { user?: Saved; roles: RoleChoice[]; organisations: Item[]; entities: Item[]; locations: Item[] }) {
  const [value, setValue] = useState(user?.role ?? ""), [name, setName] = useState(user?.name ?? "");
  const [organisation, setOrganisation] = useState<string>(user?.organisations ?? "none"), [employees, setEmployees] = useState<string>(user?.employees ?? "none");
  const [done, setDone] = useState<ActionResult>();
  const role = roles.find((r) => r.value === value), asks = asksOf(value, role?.levels), { password, email } = (done?.data ?? {}) as { password?: string | null; email?: string };
  const opens = role?.levels ? opensOf(role.levels) : [], who = name.trim().split(/\s+/)[0] || "They";
  const pick = (title: string, field: string, items: Item[], chosen: string[], none: string) => (
    <fieldset>
      <legend className="label">{title}</legend>
      <div className="max-h-56 overflow-y-auto">
        {items.map((x) => <label key={x.id} className="flex items-center gap-2 py-1 text-sm"><input type="checkbox" name={field} value={x.id} defaultChecked={chosen.includes(x.id)} className="h-4 w-4 shrink-0 accent-brand-600" />{x.name}</label>)}
      </div>
      {!items.length && <p className="text-sm text-ink-500">{none}</p>}
    </fieldset>
  );
  if (done && !user) return (
    <Card title={`${name.trim()} can sign in`} className="max-w-xl">
      <div role="status" tabIndex={-1} ref={focus} className="outline-none">
        {done.message && <p className="mb-3 text-sm text-ink-700">{done.message}</p>}
        <p className="text-sm text-ink-700">Pass these on yourself. Nothing was sent by email, and the password shows only now. They choose their own when they first sign in.</p>
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm"><dt className="text-ink-500">Email</dt><dd className="break-all">{email}</dd><dt className="text-ink-500">Password</dt><dd className="select-all break-all font-mono font-semibold">{password}</dd></dl>
      </div>
      <Link href="/console/admins" className="btn-primary mt-5">Done</Link>
    </Card>
  );
  return (
    <div className="grid items-start gap-6 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <ActionForm action={saveStaffUser} render={(s) => !user && <OnSaved state={s} run={() => setDone(s)} />}>
          {user && <input type="hidden" name="id" value={user.id} />}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name"><input name="name" className="input" required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" /></Field>
            <Field label="Work email"><input name="email" type="email" className="input" required maxLength={200} defaultValue={user?.email} autoComplete="off" /></Field>
            <Field label="Role">
              <select name="role" className="input" required value={value} onChange={(e) => setValue(e.target.value)}>
                <option value="">Choose</option>
                {([["Your roles", true], ["Axiom’s roles", false]] as const).map(([label, made]) => roles.some((r) => r.made === made) && <optgroup key={label} label={label}>{roles.filter((r) => r.made === made).map((r) => <option key={r.value} value={r.value}>{r.name}</option>)}</optgroup>)}
              </select>
            </Field>
          </div>
          <div className="mt-5 space-y-5">
            {asks.organisation && <div className="max-w-sm"><Field label="Their organisation"><select name="collegeId" className="input" required defaultValue={user?.collegeId ?? ""}><option value="">Choose</option>{organisations.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field></div>}
            {asks.organisations && (
              <div className="space-y-3">
                <div className="max-w-sm"><Field label="Campus candidates of"><select name="organisations" className="input" value={organisation} onChange={(e) => setOrganisation(e.target.value)}><option value="none">No organisation</option><option value="chosen">Chosen organisations</option><option value="all">All organisations</option></select></Field></div>
                {organisation === "chosen" && pick("Organisations", "organisation", organisations, user?.organisationIds ?? [], "There are no organisations yet. Add them under Organisations.")}
              </div>
            )}
            {asks.openings && <div className="max-w-sm"><Field label="Jobs and the people who apply" hint="Give someone a job on the job’s Details."><select name="openings" className="input" defaultValue={user?.openings ?? "given"}><option value="given">Only jobs given to them</option><option value="all">All jobs</option></select></Field></div>}
            {asks.mandates && <div className="max-w-sm"><Field label="Mandates"><select name="mandates" className="input" defaultValue={user?.mandates ?? "given"}><option value="given">Only mandates given to them</option><option value="all">All mandates</option></select></Field></div>}
            {asks.employees && (
              <div className="space-y-3">
                <div className="max-w-sm"><Field label="Employees, offers and joiners of"><select name="employees" className="input" value={employees} onChange={(e) => setEmployees(e.target.value)}><option value="none">Nobody</option><option value="chosen">Chosen places</option><option value="everyone">Everyone</option></select></Field></div>
                {employees === "chosen" && (
                  <>
                    <div className="grid gap-4 sm:grid-cols-2">
                      {pick("Legal entities", "entity", entities, user?.entityIds ?? [], "None yet. Add them under Structure.")}
                      {pick("Locations", "location", locations, user?.locationIds ?? [], "None yet. Add them under Structure.")}
                    </div>
                    <p className="text-sm text-ink-500">If you choose both, a person must match both.</p>
                  </>
                )}
              </div>
            )}
          </div>
          <div className="mt-5"><Submit>{user ? "Save" : "Add user"}</Submit></div>
        </ActionForm>
      </Card>
      <Card title={`${who} may open`}>
        <div aria-live="polite">
          {!role ? <p className="text-sm text-ink-500">Choose a role to see what it opens.</p> : role.opens ? <p className="text-sm text-ink-700">{role.opens}</p> : (
            <>
              <ul className="space-y-1.5 text-sm">{opens.map((o) => <li key={o.module} className="flex justify-between gap-4"><span>{o.name}</span><span className="text-ink-500">{o.level === "SEE" ? "See" : "Manage"}</span></li>)}</ul>
              <p className="mt-3 border-t border-ink-100 pt-3 text-sm text-ink-700">{role.ticks?.length ? `Also: ${role.ticks.map((t) => TICKS[t].toLowerCase()).join(", ")}.` : "No salaries, personal papers or downloads."}</p>
            </>
          )}
        </div>
      </Card>
    </div>
  );
}
