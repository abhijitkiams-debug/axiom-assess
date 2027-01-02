"use client";
import { useState } from "react";
import { saveMadeRole } from "@/app/console/role-actions";
import { MODULE_KEYS, MODULES, TICKS, withNeeds, type Level, type Levels, type Module, type Tick } from "@/lib/modules";
import { TICK_ABOUT } from "@/lib/roles/fixed";
import { ActionForm, Submit } from "./forms";
import { Field } from "./ui";

const LEVELS: [Level | "", string][] = [["", "No access"], ["SEE", "See"], ["MANAGE", "Manage"]];
const list = (names: string[]) => names.join(names.length > 2 ? ", " : " and ");

/** One role: what each module opens, and the three things that are never part of one. */
export default function RoleForm({ role }: { role: { id?: string; revision?: number; name: string; levels: Levels; ticks: Tick[]; people?: number } }) {
  const [levels, setLevels] = useState(role.levels), [note, setNote] = useState("");
  const pick = (m: Module, to: Level | "") => {
    const { levels: now, added } = withNeeds({ ...levels, [m]: to || undefined });
    setLevels(now);
    setNote(added.map((a) => `${MODULES[a].name} ${a === m ? "stays" : "is now"} at See, because ${list(MODULE_KEYS.filter((x) => now[x] && MODULES[x].needs === a).map((x) => MODULES[x].name))} ${a === m ? "needs it" : "shows its people"}.`).join(" "));
  };
  return (
    <ActionForm action={saveMadeRole} className="pb-5 [&>div:last-child]:px-5">
      {role.id && <input type="hidden" name="id" value={role.id} />}
      <input type="hidden" name="revision" value={role.revision ?? 0} />
      <div className="max-w-md px-5 pt-5"><Field label="Name"><input name="name" className="input" required minLength={2} maxLength={60} defaultValue={role.name} autoComplete="off" /></Field></div>
      <ul className="mt-2 divide-y divide-ink-100">
        {MODULE_KEYS.map((m) => (
          <li key={m} role="radiogroup" aria-label={MODULES[m].name} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-5 py-2.5">
            <span className="text-sm font-medium">{MODULES[m].name}</span>
            <span className="flex gap-5">
              {LEVELS.map(([v, label]) => (
                <label key={v} className="flex items-center gap-2 py-1 text-sm">
                  <input type="radio" name={m} value={v} checked={(levels[m] ?? "") === v} onChange={() => pick(m, v)} className="h-4 w-4 accent-brand-600" />{label}
                </label>
              ))}
            </span>
          </li>
        ))}
      </ul>
      <p role="status" className="px-5 text-sm text-ink-700">{note}</p>
      <div className="mt-2 space-y-2 border-t border-ink-100 px-5 py-4">
        <p className="label">Never part of a module</p>
        {(Object.keys(TICKS) as Tick[]).map((t) => (
          <label key={t} className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="tick" value={t} defaultChecked={role.ticks.includes(t)} className="mt-0.5 h-4 w-4 shrink-0 accent-brand-600" />
            <span><span className="font-medium">{TICKS[t]}</span><span className="block text-ink-500">{TICK_ABOUT[t]}</span></span>
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3 px-5">
        <Submit>Save role</Submit>
        {!!role.people && <span className="text-sm text-ink-500">This changes what {role.people === 1 ? "1 person" : `${role.people} people`} can open.</span>}
      </div>
    </ActionForm>
  );
}
