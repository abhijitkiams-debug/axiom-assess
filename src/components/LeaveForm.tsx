"use client";
import { useRef, useState } from "react";
import type { ActionResult } from "@/app/console/actions";
import { ActionForm, OnSaved, Submit } from "@/components/forms";
import { Field } from "@/components/ui";
import type { Plan } from "@/lib/leave/requests";
import { dayCount, showDays } from "@/lib/leave/show";
import { showDay } from "@/lib/people/fields";

type Answer = Plan | { error: string };
/** `they`: HR records it for someone. */
function say(p: Plan, they?: boolean) {
  const free = p.free.map((d) => `${showDay(d.day)}${d.holiday ? ` (${d.holiday})` : ""}`);
  return [
    ...(p.days ? [`${dayCount(p.days)}.`] : []),
    ...(p.days && free.length ? [`Free: ${free.slice(0, 12).join(", ")}${free.length > 12 ? ` and ${free.length - 12} more` : ""}.`] : []),
    ...(p.after !== null && !p.problem ? [`After this ${they ? "they" : "you"} have ${showDays(p.after)}.`] : []),
  ].join(" ");
}

/** Asking for leave, or HR recording it for someone (`employeeId`). Shows what it costs while the form is filled in. `formKey`: a new one each time the page is drawn, so one form is one request. */
export default function LeaveForm({ types, action, plan, formKey, employeeId }: {
  types: { id: string; name: string; halfDays: boolean }[];
  action: (s: ActionResult, f: FormData) => Promise<ActionResult>;
  plan: (f: FormData) => Promise<Answer>;
  formKey: string;
  employeeId?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const latest = useRef(0);
  const [type, setType] = useState(types[0]?.id);
  const [from, setFrom] = useState("");
  const [answer, setAnswer] = useState<Answer | "asking" | "failed" | null>(null);
  const halves = types.find((t) => t.id === type)?.halfDays;
  // After the browser has drawn the change, so a field that just went away isn't sent.
  const look = () => setTimeout(() => {
    const form = box.current?.querySelector("form");
    const mine = ++latest.current;
    if (!form || !new FormData(form).get("fromDay")) return setAnswer(null);
    setAnswer("asking");
    plan(new FormData(form)).then((r) => { if (mine === latest.current) setAnswer(r); }, () => { if (mine === latest.current) setAnswer("failed"); });
  });
  // Kept while a new answer is on its way, so the unpaid box doesn't vanish under the pointer.
  const [known, setKnown] = useState<Plan | null>(null);
  const now = answer !== null && typeof answer === "object" && !("error" in answer) ? answer : null;
  if (now && now !== known) setKnown(now);
  if (answer === null && known) setKnown(null);
  return (
    <div ref={box} onChange={(e) => { if ((e.target as HTMLElement).tagName !== "TEXTAREA") look(); }} onBlur={(e) => { if (employeeId && e.target.tagName === "TEXTAREA") look(); }}>
      <ActionForm action={action} className="space-y-4" render={(s) => <OnSaved state={s} run={() => { box.current?.querySelector("form")?.reset(); setType(types[0]?.id); setFrom(""); setAnswer(null); }} />}>
        <input type="hidden" name="formKey" value={formKey} />
        {employeeId && <input type="hidden" name="employeeId" value={employeeId} />}
        <Field label="Kind of leave"><select name="typeId" className="input" onChange={(e) => setType(e.target.value)}>{types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="First day"><input type="date" name="fromDay" className="input" required onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="Last day" hint="Leave empty for one day."><input type="date" name="toDay" className="input" min={from || undefined} /></Field>
          {halves && <>
            <Field label="On the first day"><select name="fromHalf" className="input"><option value="">The whole day</option><option value="1">From midday</option></select></Field>
            <Field label="On the last day"><select name="toHalf" className="input"><option value="">The whole day</option><option value="1">Until midday</option></select></Field>
          </>}
        </div>
        <Field label={employeeId ? "Reason" : "Note (optional)"}><textarea name="note" className="input" rows={2} maxLength={500} /></Field>
        {known?.unpaidOffered && known.short > 0 && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="restUnpaid" value="1" className="h-4 w-4 accent-brand-600" /> Take the {dayCount(known.short)} not covered as unpaid</label>}
        <div role="status" className="space-y-1 break-words rounded-lg bg-ink-50 px-3 py-2 text-sm text-ink-700">
          {answer === null ? "Choose the days to see what they cost." : answer === "asking" ? "Checking…" : answer === "failed" ? "This could not be checked. Change a day to try again."
            : "error" in answer ? answer.error : <>{say(answer, !!employeeId) && <p>{say(answer, !!employeeId)}</p>}{answer.problem && <p className="font-semibold text-rose-700">{answer.problem}</p>}</>}
        </div>
        <Submit pending={employeeId ? "Recording…" : "Asking…"}>{employeeId ? "Record leave" : "Ask"}</Submit>
      </ActionForm>
    </div>
  );
}
