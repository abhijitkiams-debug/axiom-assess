"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { ActionResult } from "@/app/console/actions";
import { previewGroup, savePeopleGroup } from "@/app/console/employee-actions";
import { ActionForm, Submit } from "@/components/forms";
import { Field } from "@/components/ui";
import { FIELD_LABEL } from "@/lib/people/fields";
import type { Rules } from "@/lib/people/groups";

type Who = { total: number; names: string[] };
const say = ({ total, names }: Who) => (total === 0 ? "Nobody." : `${total.toLocaleString("en-IN")} ${total === 1 ? "person" : "people"}: ${names.join(", ")}${total > names.length ? ` and ${(total - names.length).toLocaleString("en-IN")} more` : ""}.`);

/** Empties the form for the next group; "Added." stays. */
function OnAdded({ state, run }: { state: ActionResult; run: () => void }) {
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each answer
  useEffect(() => { if (state?.ok) run(); }, [state]);
  return null;
}

/** Shows who is in the group while its rules are being chosen. */
export default function GroupForm({ group, choices }: { group?: { id: string; name: string; rules: Rules }; choices: [keyof Rules, { id: string; name: string }[]][] }) {
  const box = useRef<HTMLDivElement>(null);
  const latest = useRef(0);
  const [who, setWho] = useState<Who | "asking" | "failed">("asking");
  const ask = () => {
    const form = box.current?.querySelector("form");
    if (!form) return;
    const mine = ++latest.current;
    setWho("asking");
    previewGroup(new FormData(form)).then((r) => { if (mine === latest.current) setWho(r); }, () => { if (mine === latest.current) setWho("failed"); });
  };
  useEffect(ask, []);
  return (
    <div ref={box} onChange={(e) => { if ((e.target as HTMLInputElement).type === "checkbox") ask(); }}>
      <ActionForm action={savePeopleGroup} className="space-y-4" render={(s) => <OnAdded state={s} run={() => { box.current?.querySelector("form")?.reset(); ask(); }} />}>
        {group && <input type="hidden" name="id" value={group.id} />}
        <Field label="Name"><input name="name" className="input" maxLength={80} defaultValue={group?.name} placeholder="Risk team, Bengaluru" autoFocus={!!group} required /></Field>
        {choices.map(([rule, items]) => (
          <fieldset key={rule}>
            <legend className="label">{FIELD_LABEL[rule]}</legend>
            <div className="max-h-44 overflow-y-auto">
              {items.map((i) => <label key={i.id} className="flex items-center gap-2 py-1 text-sm"><input type="checkbox" name={rule} value={i.id} defaultChecked={group?.rules[rule]?.includes(i.id)} className="h-4 w-4 shrink-0 accent-brand-600" /><span className="min-w-0 break-words">{i.name}</span></label>)}
              {items.length === 0 && <p className="text-sm text-ink-500">None yet. Add them under Structure.</p>}
            </div>
          </fieldset>
        ))}
        <p className="text-sm text-ink-500">Someone must match every heading you use, with any one of the choices under it. A department includes those inside it. Choose nothing for everyone.</p>
        <div className="rounded-lg bg-ink-50 px-3 py-2 text-sm">
          <div className="font-semibold">In this group today</div>
          <p role="status" className="mt-0.5 break-words text-ink-700">{who === "asking" ? "Checking…" : who === "failed" ? "This could not be checked. Change a choice to try again." : say(who)}</p>
        </div>
        <div className="flex gap-2">
          <Submit>{group ? "Save" : "Add group"}</Submit>
          {group && <Link href="/console/groups" className="btn-ghost">Cancel</Link>}
        </div>
      </ActionForm>
    </div>
  );
}
