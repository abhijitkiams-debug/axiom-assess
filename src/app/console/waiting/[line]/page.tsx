import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { HIRING_ROLES } from "@/lib/access";
import { homeLimits } from "@/lib/home/limits";
import { homeViewer, linesFor, placesFrom, rowsOf } from "@/lib/home/lines";
import { PAGE } from "@/lib/people/access";
import HomeFilters, { withQuery } from "@/components/HomeFilters";
import { OpenRows } from "@/components/HomeRows";
import { Card, Empty, PageHeader, Pager, pageOf } from "@/components/ui";

export const dynamic = "force-dynamic";

/** What one number of the dashboard counts. A line this reader doesn't have isn't there. */
export default async function Waiting({ params, searchParams: s }: { params: { line: string }; searchParams: Record<string, string | string[] | undefined> }) {
  const v = await homeViewer(await requireRole(...HIRING_ROLES, "STAFF")), line = linesFor(v).find((l) => l.key === params.line);
  if (!line) notFound();
  const f = placesFrom(s), page = pageOf(s.page), here = `/console/waiting/${line.key}`;
  const [rows, limits] = await Promise.all([rowsOf(v, line.key, f), homeLimits()]), late = rows.filter((r) => r.late).length, days = line.limit && limits[line.limit];
  return (
    <>
      <PageHeader title={line.many[0].toUpperCase() + line.many.slice(1)} actions={<Link href={withQuery("/console", f)} className="btn-outline">Dashboard</Link>}
        subtitle={`${line.about}${days === null ? "" : ` Late ${line.limit === "documents" ? "from" : "after"} ${days} working day${days === 1 ? "" : "s"}${line.limit === "documents" ? " before they join" : ""}.`}`} />
      {!v.staff && <HomeFilters path={here} f={f} />}
      {rows.length === 0 ? <Empty title="Nothing is waiting" body={Object.keys(f).length ? "Nothing here at these places." : "It shows here as soon as something does."} /> : (
        <>
          <Card title={`${rows.length.toLocaleString("en-IN")} open${late ? `, ${late.toLocaleString("en-IN")} late` : ""}`} pad={false}><OpenRows rows={rows.slice((page - 1) * PAGE, page * PAGE)} /></Card>
          <Pager page={page} total={rows.length} size={PAGE} link={(p) => withQuery(here, { ...f, page: String(p) })} />
        </>
      )}
    </>
  );
}
