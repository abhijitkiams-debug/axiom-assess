import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { MANDATE_ROLES } from "@/lib/access";
import { requireAccess } from "@/lib/auth";
import { CUTS, fieldFigures, figureList, STEP_NAME, STEPS, type Conversion, type Cut } from "@/lib/field/figures";
import { companyToday, PAGE } from "@/lib/people/access";
import { withQuery } from "@/components/HomeFilters";
import { FigureRows } from "@/components/HomeRows";
import StageCounts, { FigureLink } from "@/components/StageCounts";
import { Card, Empty, PageHeader, Pager, pageOf } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Field hiring figures" };

const HERE = "/console/mandates/figures";
const CUT_NAME: Record<Cut, string> = { recruiter: "Recruiter", agency: "Agency", lender: "Lender", state: "State" };

/** How the reader's mandates are doing (field-hiring FR-A12). Every number opens the list it counts. */
export default async function Figures({ searchParams: s }: { searchParams: { list?: string; page?: string } }) {
  const u = await requireAccess("FIELD", "SEE", ...MANDATE_ROLES), today = await companyToday();
  if (typeof s.list === "string") {
    const page = pageOf(s.page), key = s.list, list = await figureList(u, today, key, page);
    if (!list) notFound();
    return (
      <>
        <PageHeader kicker={<Link href={HERE} className="hover:underline">Field hiring figures</Link>} title={list.title} subtitle={`${list.total.toLocaleString("en-IN")} in the list.`} />
        {list.rows.length === 0 ? <Empty title="Nothing to count" body="It shows here as soon as there is something." /> : <Card pad={false}><FigureRows rows={list.rows} /></Card>}
        <Pager page={page} total={list.total} size={PAGE} link={(p) => withQuery(HERE, { list: key, page: String(p) })} />
      </>
    );
  }
  const f = await fieldFigures(u, today);
  if (!f) redirect("/console/mandates");
  return (
    <>
      <PageHeader kicker={<Link href="/console/mandates" className="hover:underline">Mandates</Link>} title="Field hiring figures" subtitle="Press a number to see who or what it counts." />
      <Card title="People in open mandates" className="mb-6"><StageCounts stages={f.stages} /></Card>
      <Card title="How long mandates have been open" className="mb-6">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3 lg:grid-cols-5">
          {f.ages.map((a, i) => <FigureLink key={a.label} label={a.label} n={a.n} list={`age:${i}`} />)}
          <FigureLink label="Past their target date" n={f.pastTarget} list="late" />
        </dl>
      </Card>
      <h2 className="mb-1 font-display text-lg font-semibold text-ink-900">From added to first visit</h2>
      <p className="mb-4 max-w-2xl text-sm text-ink-600">Everyone added in the last 12 months. Someone who left later still counts as accepted, and their first visit too.</p>
      <div className="grid items-start gap-6 xl:grid-cols-2">{CUTS.map((cut) => <Table key={cut} cut={cut} rows={f.conversion[cut]} />)}</div>
    </>
  );
}

const share = (n: number, of: number) => `${Math.round((n / of) * 100)}%`;
const Table = ({ cut, rows }: { cut: Cut; rows: Conversion[] }) => (
  <Card title={`By ${CUT_NAME[cut].toLowerCase()}`} pad={false} className="min-w-0">
    {rows.length === 0 ? <p className="p-5 text-sm text-ink-500">Nobody was added in the last 12 months.</p> : (
      <div className="overflow-x-auto">
        <table className="table">
          <thead><tr><th scope="col">{CUT_NAME[cut]}</th>{STEPS.map((step) => <th key={step} scope="col" className="text-right">{STEP_NAME[step]}</th>)}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id ?? "none"}>
                <td className="break-words font-medium text-ink-900">{r.name}</td>
                {STEPS.map((step) => (
                  <td key={step} className="text-right tabular-nums">
                    {r[step] ? <Link href={withQuery(HERE, { list: `${cut}:${step}:${r.id ?? "none"}` })} className="font-semibold text-brand-700 hover:underline">{r[step].toLocaleString("en-IN")}<span className="sr-only"> {STEP_NAME[step].toLowerCase()}, {r.name}</span></Link> : 0}
                    {step !== "added" && <span className="ml-1.5 text-xs text-ink-500">{share(r[step], r.added)}</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}
  </Card>
);
