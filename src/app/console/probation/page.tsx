import Link from "@/components/Link";
import { probationsDue } from "@/lib/exit/probation";
import { VIEWS } from "@/lib/exit/words";
import { showDay } from "@/lib/people/fields";
import { requirePeople } from "@/lib/people/guard";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function Probation() {
  const { viewer } = await requirePeople("PROBATION", "SEE");
  const due = await probationsDue(viewer);
  return (
    <>
      <PageHeader title="Probation" subtitle="Whose probation ends in the next 30 days, or has ended without a decision." actions={viewer.scope === "all" && <Link href="/console/exits/setup" className="btn-outline">Set up probation</Link>} />
      {!due.length ? (
        <Empty title="No probation ends in the next 30 days" body={viewer.scope === "all" ? "Probation starts by itself for people who join, once it is switched on in setup." : "People appear here 30 days before their probation ends."} />
      ) : (
        <Card pad={false}>
          <ul className="divide-y divide-ink-100">
            {due.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4 text-sm">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="break-words"><Link href={`/console/employees/${p.employeeId}`} className="font-semibold hover:underline">{p.name}</Link> <span className="text-ink-500">{p.number}</span></p>
                  <p className="text-ink-700">{p.overdue ? "Ended" : "Ends"} {showDay(p.endsOn)}</p>
                  <p className="break-words text-ink-500">{p.view ? `${p.viewBy ?? "Their manager"} suggests: ${VIEWS[p.view]}.${p.viewNote ? ` “${p.viewNote}”` : ""}` : p.managerName ? `Waiting for ${p.managerName}’s view.` : "They have no manager to ask."}</p>
                </div>
                {p.overdue && <Badge tone="red">Overdue</Badge>}
                <Link href={`/console/employees/${p.employeeId}?do=probation`} className="btn-outline btn-sm">Decide<span className="sr-only"> on {p.name}</span></Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
