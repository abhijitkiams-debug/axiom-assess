import Link from "@/components/Link";
import { notFound } from "next/navigation";
import type { Viewer } from "@/lib/people/access";
import { departmentFor } from "@/lib/people/chart";
import { LEVEL } from "@/lib/people/chart-view";
import { isDay, showDay } from "@/lib/people/fields";
import Face from "./Face";
import { people } from "./OrgChart";
import { Badge, Card, Facts,PageHeader, Pager, pageOf } from "./ui";

/** A department: who heads it, who is in it and what is inside it (FR-C6). */
export default async function Department({ viewer, base, id, s }: { viewer: Viewer; base: string; id: string; s: { on?: string; page?: string } }) {
  const day = viewer.scope && isDay(s.on) ? s.on : viewer.today, d = await departmentFor(viewer, id, day);
  if (!d) notFound();
  const page = pageOf(s.page), past = d.day !== viewer.today, on = past ? `?on=${d.day}` : "", to = (x: string) => `${base}/departments/${x}${on}`;
  const count = people(d.all, d.offRole);
  return (
    <>
      <PageHeader title={d.name} subtitle={`${count}${d.inner.length ? ", with the departments inside it" : ""}${past ? `, on ${showDay(d.day)}` : ""}.`} actions={<Link href={`${base}?view=department${past ? `&on=${d.day}` : ""}`} className="btn-outline">All departments</Link>} />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <Card title="About">
            <Facts rows={[
              ...(d.above.length ? [["Inside", d.above.map((a, i) => <span key={a.id}>{i > 0 && ", "}<Link href={to(a.id)} className="hover:underline">{a.name}</Link></span>)] as [string, React.ReactNode]] : []),
              ["Headed by", past ? <span className="font-normal text-ink-600">Kept for today only</span> : d.head && <>{d.head.name}{d.head.job && <span className="block font-normal text-ink-600">{d.head.job}</span>}</>],
              ["Locations", d.places.map((x) => `${x.name} (${x.n})`).join(", ")],
            ]} />
          </Card>
          {d.inner.length > 0 && (
            <Card title={`Inside it (${d.inner.length})`} pad={false}>
              <ul className="divide-y divide-ink-100">{d.inner.map((x) => <li key={x.id} className="flex justify-between gap-4 px-5 py-3 text-sm"><span className="min-w-0 break-words"><Link href={to(x.id)} className="font-semibold hover:underline">{x.name}</Link>{x.head && <span className="block text-ink-600">Headed by {x.head.name}</span>}</span><span className="shrink-0 tabular-nums text-ink-600">{x.all}{x.offRole > 0 && ` and ${x.offRole} off-role`}</span></li>)}</ul>
            </Card>
          )}
          {d.jobs && !past && (
            <Card title="Open jobs">
              {d.jobs.length ? <ul className="space-y-2 text-sm">{d.jobs.map((j) => <li key={j.id} className="flex justify-between gap-4"><Link href={`/console/openings/${j.id}`} className="min-w-0 break-words font-semibold hover:underline">{j.title}</Link><span className="shrink-0 tabular-nums text-ink-600">{j.left} to fill</span></li>)}</ul> : <p className="text-sm text-ink-600">None with places to fill.</p>}
            </Card>
          )}
          {d.joiners && !past && (
            <Card title="Joining soon">
              {d.joiners.length ? <ul className="space-y-2 text-sm">{d.joiners.map((j) => <li key={j.href} className="flex justify-between gap-4"><Link href={j.href} className="min-w-0 break-words font-semibold hover:underline">{j.name}</Link><span className="shrink-0 text-ink-600">{showDay(j.on)}</span></li>)}</ul> : <p className="text-sm text-ink-600">Nobody yet.</p>}
            </Card>
          )}
        </div>
        <div>
          <Card title={`In ${d.name} itself (${d.people.length})`} pad={false}>
            {d.people.length === 0 ? <p className="p-5 text-sm text-ink-600">Nobody. {d.all + d.offRole > 0 && "Everyone is in a department inside it."}</p> : (
              <ul className="divide-y divide-ink-100">
                {d.people.slice((page - 1) * LEVEL, page * LEVEL).map((p) => (
                  <li key={p.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                    <Face id={p.id} name={p.name} photo={p.photo} />
                    <span className="min-w-0 break-words"><Link href={past ? `/console/employees/${p.id}${on}` : `${base}/people/${p.id}`} prefetch={false} className="font-semibold hover:underline">{p.name}</Link>{p.offRole && <Badge className="ml-2">Off-role</Badge>}<span className="block text-ink-600">{[p.job, p.location].filter(Boolean).join(" · ")}</span></span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Pager page={page} total={d.people.length} size={LEVEL} link={(n) => `?${new URLSearchParams({ ...(past && { on: d.day }), page: String(n) })}`} />
        </div>
      </div>
    </>
  );
}
