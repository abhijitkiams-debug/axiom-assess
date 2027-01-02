import Link from "next/link";
import { ManagerList } from "@/components/EmployeeFields";
import { ActionForm, Submit } from "@/components/forms";
import { Card, Field, PageHeader } from "@/components/ui";
import { managerChoices } from "@/lib/people/access";
import { gapsFor, MANY, type GapPerson } from "@/lib/people/chart";
import { requirePeople, shapes } from "@/lib/people/guard";
import { giveNewManager } from "../../employee-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Gaps in the chart" };

const MOST = 100; // to tick at once; the next ones appear when these are done
const LINK = "font-semibold text-brand-600 hover:underline";

export default async function ChartGaps() {
  const { viewer, user } = await requirePeople("EMPLOYEES");
  const g = await gapsFor(viewer);
  const managers = [
    ...g.leaving.map((m) => ({ key: m.id, title: `${m.left ? "Manager has left" : "Manager is leaving"}: ${m.name}`, whole: m.mine, team: m.team })),
    { key: "none", title: "Nobody above them", whole: false, team: g.none },
  ].filter((x) => x.team.length > 0);
  const box = (p: GapPerson) => (
    <label key={p.id} className="flex items-start gap-2 py-1.5 text-sm">
      <input type="checkbox" name="person" value={`${p.id} ${p.version}`} disabled={!p.may} className="mt-0.5 h-4 w-4 shrink-0 accent-brand-600" />
      <span className="min-w-0 break-words font-medium text-ink-900">{p.name}<span className="block font-normal text-ink-600">{p.may ? [p.job, p.department].filter(Boolean).join(" · ") : "You. Someone else in HR can change this."}</span></span>
    </label>
  );
  return (
    <>
      <PageHeader title="Gaps in the chart" subtitle={`As of today${viewer.scope === "all" ? "" : ", in the places you look after"}.`} actions={<Link href="/console/chart" className="btn-outline">Organisation chart</Link>} />
      <div className="space-y-6">
        {/* The form stays when the last gap is closed, or its answer would go with it. */}
        <Card title={managers.length ? "Who needs a manager" : "Everyone has a manager"}>
          <ActionForm action={giveNewManager}>
            {managers.length === 0 ? <p className="text-sm text-ink-600">Nobody’s manager has left, or is leaving without someone after them.</p> : (<>
              <ManagerList people={await managerChoices(viewer)} />
              <div className="space-y-6">
                {managers.map((m) => (
                  <fieldset key={m.key}>
                    <legend className="text-sm font-semibold text-ink-900">{m.title} ({m.team.length})</legend>
                    {m.key === "none" && <p className="mt-1 text-sm text-ink-600">Right for whoever leads the company. For anyone else, choose a manager.</p>}
                    {m.whole && <Link href={`/console/employees/${m.key}?do=team`} className={`mt-1 inline-block text-sm ${LINK}`}>Move the whole team</Link>}
                    <div className="mt-1 grid max-h-72 gap-x-4 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">{m.team.slice(0, MOST).map(box)}</div>
                    {m.team.length > MOST && <p className="mt-1 text-sm text-ink-600">The first {MOST} are here. The next ones appear when these are done.</p>}
                  </fieldset>
                ))}
              </div>
              <div className="mt-6 grid gap-4 border-t border-ink-100 pt-5 sm:grid-cols-3">
                <Field label="New manager for those ticked"><input name="MANAGER" list="managers" className="input" placeholder="Name or number" autoComplete="off" required /></Field>
                <Field label="From"><input name="startsOn" type="date" className="input" defaultValue={viewer.today} required /></Field>
                <Field label="Why"><input name="reason" className="input" maxLength={300} autoComplete="off" required /></Field>
              </div>
              <div className="mt-4"><Submit>Give them this manager</Submit></div>
            </>)}
          </ActionForm>
        </Card>
        {g.wide.length > 0 && (
          <Card title={`More than ${MANY} people reporting to one manager`}>
            <ul className="space-y-2 text-sm">{g.wide.map((m) => <li key={m.id} className="flex flex-wrap justify-between gap-x-4"><span className="min-w-0 break-words font-medium text-ink-900">{m.name}, {m.direct} direct</span>{m.may && <Link href={`/console/employees/${m.id}?do=team`} className={LINK}>Move some of them<span className="sr-only"> from {m.name}</span></Link>}</li>)}</ul>
          </Card>
        )}
        {g.headless.length > 0 && (
          <Card title={`Departments without a head (${g.headless.length})`}>
            <ul className="space-y-2 text-sm">{g.headless.map((d) => <li key={d.id} className="flex flex-wrap justify-between gap-x-4"><span className="min-w-0 break-words font-medium text-ink-900">{d.name}</span>{shapes(user, viewer) && <Link href={`/console/structure?kind=DEPARTMENT&edit=${d.id}`} className={LINK}>Choose a head<span className="sr-only"> for {d.name}</span></Link>}</li>)}</ul>
          </Card>
        )}
      </div>
    </>
  );
}
