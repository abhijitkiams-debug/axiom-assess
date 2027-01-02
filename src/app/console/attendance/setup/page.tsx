import Link from "next/link";
import type { ReactNode } from "react";
import { clock, hours, type RuleWay } from "@/lib/attendance/day";
import { WAYS } from "@/lib/attendance/setup";
import { prisma } from "@/lib/db";
import { addDays, showDay, toDay, type Day } from "@/lib/people/fields";
import { requireMover } from "@/lib/people/guard";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import Opened from "@/components/Opened";
import { Badge, Card, Empty, Field, PageHeader, Tabs } from "@/components/ui";
import { dropAttendanceRule, dropShift, dropSite, endAttendanceRule, moveAttendanceRule, saveAttendanceRule, saveWorkShift, saveWorkSite } from "../../attendance-actions";

export const dynamic = "force-dynamic";

const HERE = "/console/attendance/setup";
const TABS = { rules: "Who marks", shifts: "Shifts", sites: "Work sites" } as const;
type Tab = keyof typeof TABS;
type Query = Partial<Record<"tab" | "edit" | "saved", string>>;

/** Which groups mark and how, the shifts they work and the sites they work at. For those who look after everyone. */
export default async function AttendanceSetup({ searchParams: s }: { searchParams: Query }) {
  const { viewer } = await requireMover("TIME");
  const tab: Tab = s.tab && s.tab in TABS ? (s.tab as Tab) : "rules";
  return (
    <>
      <PageHeader title="Rules, shifts and sites" subtitle="Only the groups you choose mark attendance. Everyone else counts as present on their working days." actions={<Link href="/console/attendance" className="btn-ghost">Attendance</Link>} />
      <Tabs items={Object.entries(TABS).map(([k, label]) => ({ href: k === "rules" ? HERE : `${HERE}?tab=${k}`, label }))} active={TABS[tab]} />
      {s.saved && !s.edit && <p role="status" className="mb-6 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Saved.</p>}
      {tab === "rules" ? <Rules edit={s.edit} today={viewer.today} /> : tab === "shifts" ? <Shifts edit={s.edit} /> : <Sites edit={s.edit} />}
    </>
  );
}

const Two = ({ list, form }: { list: ReactNode; form: ReactNode }) => <div className="grid items-start gap-6 lg:grid-cols-[1.3fr_1fr]"><div className="min-w-0 space-y-6">{list}</div><div className="min-w-0">{form}</div></div>;
/** A form card that takes the keyboard when a link opened it to edit something. */
const FormCard = ({ title, editing, children }: { title: string; editing?: string; children: ReactNode }) => (editing ? <Opened key={editing}><Card title={title}>{children}</Card></Opened> : <Card title={title}>{children}</Card>);
const Cancel = ({ tab }: { tab: Tab }) => <Link href={`${HERE}?tab=${tab}`} scroll={false} className="btn-ghost">Cancel</Link>;

async function Rules({ edit, today }: { edit?: string; today: Day }) {
  const [rules, groups, shifts] = await Promise.all([
    prisma.attendanceRule.findMany({ orderBy: [{ position: "asc" }, { id: "asc" }], include: { group: { select: { name: true } }, shift: { select: { name: true } } } }),
    prisma.peopleGroup.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }), prisma.shift.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  if (!groups.length) return <Empty title="No groups yet" body="A rule is for a group of people, such as everyone in one location. Make the group first." action={<Link href="/console/groups" className="btn-primary">Groups</Link>} />;
  const r = rules.find((x) => x.id === edit), started = !!r && toDay(r.startsOn) <= today, state = (x: (typeof rules)[number]) => (x.endsOn && toDay(x.endsOn) < today ? "ended" : toDay(x.startsOn) > today ? "ahead" : "on");
  return (
    <Two
      list={rules.length === 0 ? <Empty title="Nobody marks attendance yet" body="Choose a group and how its people mark." /> : (
        <Card pad={false}>
          <p className="border-b border-ink-100 px-5 py-3 text-sm text-ink-500">Everyone goes by the first rule in this list that is for them on that day.</p>
          <ul className="divide-y divide-ink-100">
            {rules.map((x, i) => {
              const now = state(x);
              return (
                <li key={x.id} className="flex flex-wrap items-center gap-2 px-5 py-3 text-sm">
                  <span className="min-w-0 flex-1 basis-52 break-words"><span className="font-semibold">{x.group.name}</span><span className="block text-ink-500">{WAYS[x.way as RuleWay]}. {x.shift?.name ?? "No fixed hours"}. {now === "ahead" ? "From" : "Since"} {showDay(toDay(x.startsOn))}{x.endsOn && `, until ${showDay(toDay(x.endsOn))}`}.</span></span>
                  {now === "ended" ? <Badge>Ended</Badge> : now === "ahead" && <Badge tone="brand">To come</Badge>}
                  {i > 0 && <ActionButton action={moveAttendanceRule.bind(null, x.id, -1)} className="btn-ghost btn-sm">Up<span className="sr-only">: {x.group.name}</span></ActionButton>}
                  {i < rules.length - 1 && <ActionButton action={moveAttendanceRule.bind(null, x.id, 1)} className="btn-ghost btn-sm">Down<span className="sr-only">: {x.group.name}</span></ActionButton>}
                  {now !== "ended" && <Link href={`${HERE}?edit=${x.id}`} scroll={false} className="btn-ghost btn-sm">{now === "ahead" ? "Edit" : "End"}<span className="sr-only"> {x.group.name}</span></Link>}
                  {now === "ahead" && <ActionButton action={dropAttendanceRule.bind(null, x.id)} confirm="Remove this rule?">Remove<span className="sr-only"> {x.group.name}</span></ActionButton>}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      form={r && started ? (
        <FormCard title={`End the rule for ${r.group.name}`} editing={r.id}>
          <ActionForm action={endAttendanceRule} className="space-y-4">
            <input type="hidden" name="id" value={r.id} />
            <Field label="Last day" hint="Leave it empty to let it go on. To change anything else, end this rule and add another from the next day."><input type="date" name="endsOn" className="input" min={today} defaultValue={r.endsOn ? toDay(r.endsOn) : ""} /></Field>
            <div className="flex gap-2"><Submit>Save</Submit><Cancel tab="rules" /></div>
          </ActionForm>
        </FormCard>
      ) : (
        <FormCard title={r ? `Edit the rule for ${r.group.name}` : "Add a rule"} editing={r?.id}>
          <ActionForm key={r?.id ?? rules.length} action={saveAttendanceRule} className="space-y-4">
            {r && <input type="hidden" name="id" value={r.id} />}
            <Field label="Group"><select name="groupId" className="input" defaultValue={r?.groupId ?? ""} required><option value="">Choose</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></Field>
            <Field label="How they mark" hint="Where they are is asked for only with the second one, only when they press the button, and is deleted after 90 days."><select name="way" className="input" defaultValue={r?.way ?? "APP"}>{Object.entries(WAYS).map(([k, x]) => <option key={k} value={k}>{x}</option>)}</select></Field>
            <Field label="Shift" hint="Without one, any In and Out make a whole day."><select name="shiftId" className="input" defaultValue={r?.shiftId ?? ""}><option value="">No fixed hours</option>{shifts.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="First day" hint="For a device’s file, up to 31 days back."><input type="date" name="startsOn" className="input" min={addDays(today, -31)} defaultValue={r ? toDay(r.startsOn) : today} required /></Field>
              <Field label="Last day (optional)"><input type="date" name="endsOn" className="input" defaultValue={r?.endsOn ? toDay(r.endsOn) : ""} /></Field>
            </div>
            <div className="flex gap-2"><Submit>{r ? "Save" : "Add"}</Submit>{r && <Cancel tab="rules" />}</div>
          </ActionForm>
        </FormCard>
      )}
    />
  );
}

async function Shifts({ edit }: { edit?: string }) {
  const rows = await prisma.shift.findMany({ orderBy: { name: "asc" } }), x = rows.find((r) => r.id === edit);
  return (
    <Two
      list={rows.length === 0 ? <Empty title="No shifts yet" body="Add one when people work fixed hours, so that a short day counts as half a day and coming late is seen." /> : (
        <Card pad={false}>
          <ul className="divide-y divide-ink-100">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 px-5 py-3 text-sm">
                <span className="min-w-0 flex-1 basis-52 break-words"><span className="font-semibold">{r.name}</span><span className="block text-ink-500">{clock(r.startsAt)} to {clock(r.endsAt)}{r.endsAt <= r.startsAt && " the next day"}. {r.breakMinutes ? `Break ${hours(r.breakMinutes)}` : "No break"}. {r.grace ? `${hours(r.grace)} of grace` : "No grace"}.</span></span>
                <Link href={`${HERE}?tab=shifts&edit=${r.id}`} scroll={false} className="btn-ghost btn-sm">Edit<span className="sr-only"> {r.name}</span></Link>
                <ActionButton action={dropShift.bind(null, r.id)} confirm={`Remove ${r.name}?`}>Remove<span className="sr-only"> {r.name}</span></ActionButton>
              </li>
            ))}
          </ul>
        </Card>
      )}
      form={
        <FormCard title={x ? `Edit ${x.name}` : "Add a shift"} editing={x?.id}>
          <ActionForm key={x?.id ?? rows.length} action={saveWorkShift} className="space-y-4">
            {x && <input type="hidden" name="id" value={x.id} />}
            <Field label="Name"><input name="name" className="input" maxLength={80} defaultValue={x?.name} placeholder="General shift" autoComplete="off" required /></Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Starts"><input type="time" name="startsAt" className="input" defaultValue={x ? clock(x.startsAt) : "09:30"} required /></Field>
              <Field label="Ends"><input type="time" name="endsAt" className="input" defaultValue={x ? clock(x.endsAt) : "18:30"} required /></Field>
              <Field label="Break, minutes"><input type="number" name="breakMinutes" className="input" min={0} max={1438} defaultValue={x?.breakMinutes ?? 60} /></Field>
              <Field label="Grace, minutes"><input type="number" name="grace" className="input" min={0} max={240} defaultValue={x?.grace ?? 15} /></Field>
            </div>
            <p className="text-xs text-ink-500">An end before the start is on the next day, and the hours belong to the day the shift started. Whoever comes or leaves within the grace isn’t shown as late or early.</p>
            <div className="flex gap-2"><Submit>{x ? "Save" : "Add"}</Submit>{x && <Cancel tab="shifts" />}</div>
          </ActionForm>
        </FormCard>
      }
    />
  );
}

async function Sites({ edit }: { edit?: string }) {
  const rows = await prisma.site.findMany({ orderBy: { name: "asc" } }), x = rows.find((r) => r.id === edit);
  return (
    <Two
      list={rows.length === 0 ? <Empty title="No work sites yet" body="Add them for people who mark with where they are. A mark outside every site is kept and shown to you, never turned away." /> : (
        <Card pad={false}>
          <ul className="divide-y divide-ink-100">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 px-5 py-3 text-sm">
                <span className="min-w-0 flex-1 basis-52 break-words"><span className="font-semibold">{r.name}</span><span className="block text-ink-500">{r.lat}, {r.lng}. Within {r.metres.toLocaleString("en-IN")} m.</span></span>
                <Link href={`${HERE}?tab=sites&edit=${r.id}`} scroll={false} className="btn-ghost btn-sm">Edit<span className="sr-only"> {r.name}</span></Link>
                <ActionButton action={dropSite.bind(null, r.id)} confirm={`Remove ${r.name}? Marks made there stay as they are.`}>Remove<span className="sr-only"> {r.name}</span></ActionButton>
              </li>
            ))}
          </ul>
        </Card>
      )}
      form={
        <FormCard title={x ? `Edit ${x.name}` : "Add a work site"} editing={x?.id}>
          <ActionForm key={x?.id ?? rows.length} action={saveWorkSite} className="space-y-4">
            {x && <input type="hidden" name="id" value={x.id} />}
            <Field label="Name"><input name="name" className="input" maxLength={80} defaultValue={x?.name} placeholder="Pune office" autoComplete="off" required /></Field>
            <Field label="Where it is" hint="In a map, right-click or hold the place, and copy the two numbers."><input name="place" className="input" maxLength={60} defaultValue={x ? `${x.lat}, ${x.lng}` : ""} placeholder="18.5204, 73.8567" autoComplete="off" required /></Field>
            <Field label="Distance that still counts, metres" hint="Phones indoors can be 50 to 100 m out."><input type="number" name="metres" className="input" min={20} max={50000} defaultValue={x?.metres ?? 200} required /></Field>
            <div className="flex gap-2"><Submit>{x ? "Save" : "Add"}</Submit>{x && <Cancel tab="sites" />}</div>
          </ActionForm>
        </FormCard>
      }
    />
  );
}
