import { randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import Link from "@/components/Link";
import { isHiringAdmin, manages } from "@/lib/access";
import { prisma } from "@/lib/db";
import { policyOn, ruleOn } from "@/lib/leave/balance";
import { leaveOf } from "@/lib/leave/entries";
import { leaveFor } from "@/lib/leave/views";
import { findPerson, mayManage } from "@/lib/people/access";
import { isDay, showDay, toDay } from "@/lib/people/fields";
import { requirePeople } from "@/lib/people/guard";
import { ActionForm, Submit } from "@/components/forms";
import LeaveForm from "@/components/LeaveForm";
import { Balances, Requests } from "@/components/LeaveView";
import { Card, Field, PageHeader } from "@/components/ui";
import { changeBalance, giveOwnPattern, planLeaveFor, recordLeave } from "../../leave-actions";

export const dynamic = "force-dynamic";

/** One person's leave, for HR who may see them in full. */
export default async function PersonLeave({ params, searchParams: s }: { params: { id: string }; searchParams: { on?: string } }) {
  const { viewer, user } = await requirePeople("TIME", "SEE");
  const p = await findPerson(viewer, params.id, "full");
  if (!p) notFound();
  const { today } = viewer, manage = mayManage(viewer, p);
  const on = isDay(s.on) && s.on > today && s.on <= `${Number(today.slice(0, 4)) + 2}-12-31` ? s.on : today;
  const [leave, whole, types, patterns, own] = await Promise.all([
    leaveFor(p.id, today, on),
    leaveOf(prisma, [p.id], today),
    prisma.leaveType.findMany({ orderBy: [{ position: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
    prisma.workPattern.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.patternFor.findMany({ where: { employeeId: p.id }, orderBy: { startsOn: "desc" }, include: { pattern: { select: { name: true } } } }),
  ]);
  // HR can record what someone can't ask for, too.
  const policy = policyOn(whole.get(p.id)!.person, today);
  const rules = await prisma.leaveRule.findMany({ where: { id: { in: types.flatMap((t) => (policy && ruleOn(policy, t.id, today)?.id) ?? []) } }, select: { typeId: true, give: true, halfDays: true } });
  const offered = types.flatMap((t) => { const r = rules.find((x) => x.typeId === t.id); return r ? [{ ...t, give: r.give, halfDays: r.halfDays }] : []; });
  const kept = types.filter((t) => offered.some((r) => r.id === t.id && r.give !== "NONE") || leave.types.some((x) => x.id === t.id && x.left !== null));
  return (
    <>
      <PageHeader title={<span className="break-words">{p.name}</span>} subtitle={`Leave · ${p.number}`} actions={<><Link href="/console/leave" className="btn-ghost">Leave</Link><Link href={`/console/employees/${p.id}`} className="btn-outline">Employee record</Link></>} />
      {!manage && <p className="mb-6 text-sm text-ink-500">This is your own leave. Ask for it under My record. Someone else has to change it.</p>}
      {!leave.policyId && <p className="mb-6 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">No leave policy covers {p.name} on {showDay(on)}.</p>}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="min-w-0 space-y-6">
          <Balances leave={leave} on={on} today={today} />
          <Requests leave={leave} today={today} hr={manage} readOnly={!manage || !isHiringAdmin(user)} />
        </div>
        {manage && manages(user, "TIME") && (
          <div className="min-w-0 space-y-6">
            {isHiringAdmin(user) && offered.length > 0 && <Card title="Record leave"><p className="mb-4 text-sm text-ink-500">Counts at once, without an approval.</p><LeaveForm types={offered.map(({ id, name, halfDays }) => ({ id, name, halfDays }))} action={recordLeave} plan={planLeaveFor} formKey={randomUUID()} employeeId={p.id} /></Card>}
            {kept.length > 0 && (
              <Card title="Give or correct days">
                <ActionForm action={changeBalance} className="space-y-4">
                  <input type="hidden" name="employeeId" value={p.id} />
                  <Field label="What"><select name="what" className="input"><option value="give">Give days, such as a day in lieu</option><option value="correct">Correct the balance</option></select></Field>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Kind of leave"><select name="typeId" className="input">{kept.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
                    <Field label="Days" hint="To correct downwards, write a minus: -1.5."><input name="days" className="input" placeholder="1" autoComplete="off" required /></Field>
                    <Field label="Use by (optional)" hint="Only for days you give."><input type="date" name="lapsesOn" min={today} className="input" /></Field>
                  </div>
                  <Field label="Why" hint={`${p.name} sees this.`}><input name="reason" className="input" maxLength={500} autoComplete="off" required /></Field>
                  <Submit>Save</Submit>
                </ActionForm>
              </Card>
            )}
            <Card title="Work pattern">
              {own.length === 0 ? <p className="text-sm text-ink-500">Has the pattern of their group.</p> : <ul className="space-y-1 text-sm">{own.map((o) => <li key={o.id} className="break-words">From {showDay(toDay(o.startsOn))}: {o.pattern?.name ?? "the pattern of their group"}</li>)}</ul>}
              {(patterns.length > 0 || own.length > 0) && (
                <ActionForm action={giveOwnPattern} className="mt-4 space-y-4">
                  <input type="hidden" name="employeeId" value={p.id} />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Pattern"><select name="patternId" className="input"><option value="">That of their group</option>{patterns.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
                    <Field label="From"><input type="date" name="startsOn" className="input" defaultValue={today} required /></Field>
                  </div>
                  <Submit>Save</Submit>
                </ActionForm>
              )}
            </Card>
          </div>
        )}
      </div>
    </>
  );
}
