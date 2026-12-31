import Link from "next/link";
import { notFound } from "next/navigation";
import type { Viewer } from "@/lib/people/access";
import { profileFor, type ChartPerson } from "@/lib/people/chart";
import { LEVEL } from "@/lib/people/chart-view";
import { showDay } from "@/lib/people/fields";
import Face from "./Face";
import { reports } from "./OrgChart";
import { Badge, Card, Facts, PageHeader } from "./ui";

/** Someone as whoever works here sees them (FR-C5, D8). */
export default async function Profile({ viewer, base, id }: { viewer: Viewer; base: string; id: string }) {
  const p = await profileFor(viewer, id);
  if (!p) notFound();
  const { person } = p, onChart = `${base}?who=${id}`, first = person.name.split(/\s+/)[0];
  const name = (x: ChartPerson) => (x.open ? <Link href={`${base}/people/${x.id}`} prefetch={false} className="font-semibold text-ink-900 hover:underline">{x.name}</Link> : <span className="font-semibold text-ink-900">{x.name}</span>);
  const list = (title: string, of: ChartPerson[]) => of.length > 0 && (
    <Card title={`${title} (${of.length})`} pad={false}>
      <ul className="divide-y divide-ink-100">
        {of.slice(0, LEVEL).map((x) => (
          <li key={x.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
            <Face id={x.id} name={x.name} photo={x.photo} />
            <span className="min-w-0 flex-1 break-words">{name(x)}<span className="block text-ink-600">{x.job}</span></span>
            {x.direct > 0 && <span className="shrink-0 tabular-nums text-ink-600">{reports(x)}</span>}
          </li>
        ))}
        {of.length > LEVEL && <li className="px-5 py-3 text-sm text-ink-600">And {of.length - LEVEL} more. <Link href={onChart} className="font-semibold text-brand-600 hover:underline">See them on the chart</Link></li>}
      </ul>
    </Card>
  );
  return (
    <>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-4"><Face id={person.id} name={person.name} photo={person.photo} large /><span className="min-w-0 break-words">{person.name}{p.you && <Badge className="ml-3 align-middle font-sans tracking-normal">You</Badge>}</span></span>}
        subtitle={person.job}
        actions={<><Link href={onChart} className="btn-outline">Show on the chart</Link>{p.record && <Link href={`/console/employees/${id}`} className="btn-outline">Open the record</Link>}</>}
      />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <Card title="Work">
            <Facts rows={[
              ["Department", person.departmentId && <Link href={`${base}/departments/${person.departmentId}`} className="hover:underline">{person.department}</Link>], ["Location", person.location],
              ["Work email", person.workEmail && <a href={`mailto:${person.workEmail}`} className="break-all text-brand-600 hover:underline">{person.workEmail}</a>],
              ...(person.offRole ? [["Employed by", "An agency (off-role)"] as [string, string]] : []),
              ...(p.joinedOn ? [["Joined", showDay(p.joinedOn)] as [string, string]] : []),
            ]} />
          </Card>
          <Card title="Reports to">
            {p.managerLeft ? <p className="text-sm text-ink-700">Their manager, {p.managerLeft}, has left.</p>
              : p.line.length === 0 ? <p className="text-sm text-ink-600">Nobody is above {first}.</p>
              : <ol aria-label="From the top" className="space-y-3">{p.line.map((x) => <li key={x.id} className="flex items-center gap-3 text-sm"><Face id={x.id} name={x.name} photo={x.photo} /><span className="min-w-0 break-words">{name(x)}<span className="block text-ink-600">{x.job}</span></span></li>)}</ol>}
          </Card>
        </div>
        <div className="space-y-6">
          {list("Team", p.team)}
          {list("Same manager", p.beside)}
          {!p.team.length && !p.beside.length && <p className="text-sm text-ink-600">Nobody reports to {first}, and nobody shares a manager with them.</p>}
        </div>
      </div>
    </>
  );
}
