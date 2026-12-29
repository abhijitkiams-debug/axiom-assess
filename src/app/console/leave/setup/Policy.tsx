import Link from "next/link";
import { notFound } from "next/navigation";
import type { LeavePolicy, LeaveRule } from "@prisma/client";
import { isId } from "@/lib/access";
import { prisma } from "@/lib/db";
import { GIVE_LABEL, ruleSays, showDays } from "@/lib/leave/show";
import { showDay, toDay, type Day } from "@/lib/people/fields";
import { policyState, warnings } from "@/lib/time/setup";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import Opened from "@/components/Opened";
import { Card, Field, PageHeader } from "@/components/ui";
import { copyLeavePolicy, dropPolicy, endLeavePolicy, saveLeavePolicy, saveLeaveRule, switchLeavePolicy } from "../../leave-actions";

const HERE = "/console/leave/setup";
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function PolicyFields({ groups, value: p }: { groups: { id: string; name: string }[]; value?: LeavePolicy }) {
  return (
    <>
      {p && <input type="hidden" name="id" value={p.id} />}
      <Field label="Name"><input name="name" className="input" maxLength={80} defaultValue={p?.name} placeholder="Office staff" autoComplete="off" required /></Field>
      <Field label="Who it is for" hint="Groups are made under Groups."><select name="groupId" className="input" defaultValue={p?.groupId ?? ""}><option value="">Everyone except contractors</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></Field>
      {p?.startsOn ? <input type="hidden" name="yearMonth" value={p.yearMonth} /> : <Field label="Its leave year starts in"><select name="yearMonth" className="input" defaultValue={p?.yearMonth ?? 1}>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select></Field>}
      <Field label="Optional holidays a person may take in a year"><input type="number" min={0} max={50} name="optionalHolidays" className="input" defaultValue={p?.optionalHolidays ?? 0} required /></Field>
    </>
  );
}

const days = (n: number | null | undefined) => (n === null || n === undefined ? "" : showDays(n));
function RuleFields({ value: r, started, today }: { value?: LeaveRule; started: boolean; today: Day }) {
  const tick = (name: string, label: string, on: boolean, hint?: string) => <label className="flex items-start gap-2 text-sm"><input type="checkbox" name={name} value="1" defaultChecked={on} className="mt-0.5 h-4 w-4 accent-brand-600" /><span>{label}{hint && <span className="block text-xs text-ink-500">{hint}</span>}</span></label>;
  const number = (name: string, label: string, value: number | null | undefined, hint?: string) => <Field label={label} hint={hint}><input type="number" min={0} max={366} name={name} className="input" defaultValue={value ?? ""} /></Field>;
  return (
    <>
      {started && <Field label="The change counts from" hint="What was given before stays."><input type="date" name="startsOn" min={today} defaultValue={today} className="input" required /></Field>}
      {tick("offered", "Offered in this policy", r?.offered ?? true)}
      <Field label="How people get it"><select name="give" className="input" defaultValue={r?.give ?? "YEARLY"}>{Object.entries(GIVE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
      <Field label="Days a year" hint="When only HR gives it, the most HR can record without giving a reason."><input name="days" inputMode="decimal" className="input" defaultValue={days(r?.days ?? 0)} autoComplete="off" /></Field>
      <fieldset className="grid gap-4 sm:grid-cols-2"><legend className="label sm:col-span-2">Only for days worked</legend>{number("workedPer", "One day for every", r?.workedPer, "days worked")}{number("workedAfter", "Once in a year they worked", r?.workedAfter, "days")}</fieldset>
      <fieldset className="space-y-3"><legend className="label">Asking</legend>
        {tick("canAsk", "People can ask for it themselves", r?.canAsk ?? true, "Otherwise HR records it.")}
        {tick("halfDays", "Half days are possible", r?.halfDays ?? true)}
        {tick("countsOff", "Days off and holidays inside it count too", r?.countsOff ?? false)}
        <div className="grid gap-4 sm:grid-cols-2">
          {number("mostAtOnce", "Most days in one go", r?.mostAtOnce, "Empty for no limit.")}
          {number("noticeDays", "Days of notice", r?.noticeDays, "Empty for none.")}
          {number("documentAfter", "Document needed for more than", r?.documentAfter, "days. Empty for never.")}
          {number("waitMonths", "Can be used after", r?.waitMonths, "months here. Empty for at once.")}
        </div>
      </fieldset>
      <fieldset className="space-y-3"><legend className="label">When the leave year ends</legend>
        <Field label="Days that carry over"><input name="carry" inputMode="decimal" className="input" defaultValue={days(r ? r.carry : 0)} autoComplete="off" /></Field>
        {tick("carryAll", "All of it carries over", r ? r.carry === null : false)}
        <Field label="What doesn’t carry over"><select name="rest" className="input" defaultValue={r?.rest ?? "LAPSE"}><option value="LAPSE">Lapses</option><option value="ENCASH">Is marked for encashment</option></select></Field>
      </fieldset>
      {tick("forWorking", "Given back for working on a day off or a holiday", r?.forWorking ?? false, "People ask from their attendance page, and their manager answers.")}
      {number("lapseDays", "Days given by hand or back lapse after", r?.lapseDays, "days. Empty for never. For days in lieu.")}
    </>
  );
}

/** One policy: what it gives, who it is for, and from when. */
export default async function Policy({ id, rule, saved, today }: { id: string; rule?: string; saved: boolean; today: Day }) {
  const [p, types, groups] = await Promise.all([
    isId(id) ? prisma.leavePolicy.findUnique({ where: { id }, include: { rules: { orderBy: { startsOn: "asc" } } } }) : null,
    prisma.leaveType.findMany({ orderBy: [{ position: "asc" }, { name: "asc" }] }),
    prisma.peopleGroup.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  if (!p) notFound();
  const below = p.rules.length ? await warnings(p.id) : [];
  const started = p.startsOn !== null, begun = started && toDay(p.startsOn!) <= today;
  const of = (typeId: string) => { const all = p.rules.filter((r) => r.typeId === typeId); return { now: all.findLast((r) => toDay(r.startsOn) <= today), next: all.filter((r) => toDay(r.startsOn) > today) }; };
  const editing = types.find((t) => t.id === rule), last = editing && p.rules.findLast((r) => r.typeId === editing.id);
  return (
    <>
      <PageHeader title={<span className="break-words">{p.name}</span>} subtitle={`${policyState(p, today)}. Its leave year starts in ${MONTHS[p.yearMonth - 1]}.`}
        actions={<><Link href={HERE} className="btn-ghost">All policies</Link><ActionButton action={copyLeavePolicy.bind(null, p.id)} className="btn-outline">Copy</ActionButton>{!begun && <ActionButton action={dropPolicy.bind(null, p.id)} className="btn-outline" confirm={`Remove ${p.name}? Nobody has used it.`}>Remove</ActionButton>}</>} />
      {saved && !editing && <p role="status" className="mb-6 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Saved.</p>}
      {below.length > 0 && (
        <div className="mb-6 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <p className="font-semibold">Parts of this may be below what the law asks.</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">{below.map((w) => <li key={w}>{w}</li>)}</ul>
          <p className="mt-2">This is our reading, not legal advice. Check with your labour lawyer. You can still switch it on.</p>
        </div>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-[1.3fr_1fr]">
        <Card title="What it gives" pad={false}>
          {types.length === 0 ? <p className="p-5 text-sm text-ink-500">No kinds of leave yet. <Link href={`${HERE}?tab=types`} className="font-semibold text-brand-700 hover:underline">Add them first</Link>.</p> : (
            <ul className="divide-y divide-ink-100">
              {types.map((t) => {
                const { now, next } = of(t.id);
                return (
                  <li key={t.id} className="flex flex-wrap items-start gap-2 px-5 py-3 text-sm">
                    <span className="min-w-0 flex-1 basis-56"><span className="block break-words font-semibold">{t.name}</span><span className="block text-ink-500">{now ? ruleSays(now) : "Not in this policy."}</span>{next.map((r) => <span key={r.id} className="block text-ink-500">From {showDay(toDay(r.startsOn))}: {ruleSays(r)}</span>)}</span>
                    <Link href={`${HERE}?policy=${p.id}&rule=${t.id}`} scroll={false} className="btn-ghost btn-sm">{now || next.length ? "Edit" : "Add"}<span className="sr-only"> {t.name}</span></Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
        <div className="space-y-6 max-lg:order-first">
          {editing && (
            <Opened key={editing.id}>
              <Card title={`${editing.name} in this policy`}>
                <ActionForm action={saveLeaveRule} className="space-y-4">
                  <input type="hidden" name="policyId" value={p.id} />
                  <input type="hidden" name="typeId" value={editing.id} />
                  <RuleFields value={last} started={started} today={today} />
                  <div className="flex gap-2"><Submit>Save</Submit><Link href={`${HERE}?policy=${p.id}`} scroll={false} className="btn-ghost">Cancel</Link></div>
                </ActionForm>
              </Card>
            </Opened>
          )}
          {!editing && (
            <>
              <Card title={started ? "First and last day" : "Switch it on"}>
                {!begun && (
                  <ActionForm action={switchLeavePolicy} className="space-y-4">
                    <input type="hidden" name="id" value={p.id} />
                    <Field label="First day" hint="From this day people get this leave. A day up to a year back gives what was due since."><input type="date" name="startsOn" className="input" defaultValue={p.startsOn ? toDay(p.startsOn) : today} required /></Field>
                    <Submit confirm="Switch this policy on? Once its first day has come, it can be ended but not taken back.">{started ? "Change the day" : "Switch on"}</Submit>
                  </ActionForm>
                )}
                {started && !begun && <ActionForm action={switchLeavePolicy}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="off" value="1" /><Submit className="btn-outline">Don’t switch it on</Submit></ActionForm>}
                {begun && (
                  <ActionForm action={endLeavePolicy} className="space-y-4">
                    <input type="hidden" name="id" value={p.id} />
                    <Field label="Last day" hint="Leave empty to let it go on. What people have stays theirs."><input type="date" name="endsOn" min={today} className="input" defaultValue={p.endsOn ? toDay(p.endsOn) : ""} /></Field>
                    <Submit>Save</Submit>
                  </ActionForm>
                )}
              </Card>
              <Card title="Details"><ActionForm action={saveLeavePolicy} className="space-y-4"><PolicyFields groups={groups} value={p} /><Submit confirm={begun ? "Save? If you chose another group, some people’s leave policy changes from the day this policy started." : undefined}>Save</Submit></ActionForm></Card>
            </>
          )}
        </div>
      </div>
    </>
  );
}
