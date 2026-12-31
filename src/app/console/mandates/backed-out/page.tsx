import Link from "next/link";
import { redirect } from "next/navigation";
import { MANDATE_ROLES } from "@/lib/access";
import { requireRole } from "@/lib/auth";
import { codeOf } from "@/lib/field/mandates";
import { fieldOn } from "@/lib/field/reach";
import { backedOut, LEFT_HOW } from "@/lib/field/visits";
import { companyToday, PAGE } from "@/lib/people/access";
import { showDay } from "@/lib/people/fields";
import { ActionButton } from "@/components/forms";
import { Badge, Card, Empty, PageHeader, Pager, pageOf } from "@/components/ui";
import { replacePerson } from "../../mandate-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Backed out" };

const HERE = "/console/mandates/backed-out";

/** Who said yes and left before 30 days, or before their first visit (field-hiring FR-A13). HR opens their place again from here. */
export default async function BackedOut({ searchParams: s }: { searchParams: { page?: string } }) {
  const u = await requireRole(...MANDATE_ROLES);
  if (!(await fieldOn())) redirect("/console/mandates");
  const rows = await backedOut(u, await companyToday()), page = pageOf(s.page);
  return (
    <>
      <PageHeader kicker={<Link href="/console/mandates" className="hover:underline">Mandates</Link>} title="Backed out" subtitle="They accepted, then left before their first visit or before 30 days. The day they joined is day 1." />
      {rows.length === 0 ? <Empty title="Nobody has backed out" body="They show here the day after they leave." /> : (
        <>
          <Card title={`${rows.length.toLocaleString("en-IN")} ${rows.length === 1 ? "person" : "people"}`} pad={false}>
            <ul className="divide-y divide-ink-100">
              {rows.slice((page - 1) * PAGE, page * PAGE).map((g) => (
                <li key={g.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 px-5 py-3 text-sm">
                  <div className="min-w-0 flex-1 basis-64 break-words">
                    <Link href={`/console/mandates/${g.mandateId}/${g.id}`} className="font-semibold text-ink-900 hover:underline">{g.name}</Link>
                    <p className="text-ink-500">{codeOf(g.number)}, {g.lender}, {g.city}{g.broughtBy && `. Brought by ${g.broughtBy}`}</p>
                    <p className="text-ink-700">{LEFT_HOW[g.how]}, {showDay(g.leftOn)}{g.day !== null && `, on day ${g.day}`}. {g.visitedOn ? `First visit ${showDay(g.visitedOn)}.` : "No first visit."}</p>
                    {g.why && <p className="text-ink-700">“{g.why}”</p>}
                  </div>
                  {g.replacedOn ? <Badge tone="green">Replaced {showDay(g.replacedOn)}</Badge>
                    : g.mayReplace && <ActionButton action={replacePerson.bind(null, g.id)} className="btn-outline btn-sm" confirm={`Open ${g.name}’s place again?`}>Replace<span className="sr-only"> {g.name}</span></ActionButton>}
                </li>
              ))}
            </ul>
          </Card>
          <Pager page={page} total={rows.length} size={PAGE} link={(p) => `${HERE}?page=${p}`} />
        </>
      )}
    </>
  );
}
