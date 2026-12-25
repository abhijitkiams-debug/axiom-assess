import Link from "next/link";
import { listDirectory, PAGE } from "@/lib/people/access";
import { requireEmployee } from "@/lib/people/guard";
import { Card, Empty, PageHeader, Pager, pageOf, Search } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Directory" };

export default async function Directory({ searchParams: s }: { searchParams: { q?: string; page?: string } }) {
  const { viewer } = await requireEmployee();
  const [q, page] = [typeof s.q === "string" ? s.q.slice(0, 120) : "", pageOf(s.page)];
  const { rows, total } = await listDirectory(viewer, q, page);
  return (
    <>
      <PageHeader title="Directory" subtitle="Everyone who works here." />
      {!viewer.employed ? <Empty title="Not open yet" body="The directory opens on the day you join." /> : (
        <>
          <Search q={q} placeholder="Name, email, department or location" />
          {rows.length === 0 ? <Empty title="Nobody matches" action={<Link href="/my/directory" className="btn-outline">Show everyone</Link>} /> : (
            <Card pad={false}>
              <ul className="divide-y divide-ink-100">
                {rows.map((p, i) => (
                  <li key={i} className="grid gap-x-6 gap-y-0.5 px-5 py-3 text-sm sm:grid-cols-3">
                    <span className="min-w-0"><span className="block break-words font-semibold">{p.name}</span><span className="text-ink-500">{p.designation}</span></span>
                    <span className="min-w-0 break-words text-ink-700">{[p.department, p.location].filter(Boolean).join(" · ")}</span>
                    <span className="min-w-0">{p.workEmail && <a href={`mailto:${p.workEmail}`} className="break-all font-medium text-brand-600 hover:underline">{p.workEmail}</a>}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <Pager page={page} total={total} size={PAGE} link={(n) => `?${new URLSearchParams({ ...(q && { q }), page: String(n) })}`} />
        </>
      )}
    </>
  );
}
