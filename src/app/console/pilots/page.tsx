import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { ORG_LABEL } from "@/lib/pilot";
import { Badge, Card, Empty, PageHeader, fmtDate } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pilot requests" };

export default async function PilotRequests() {
  await requireRole("SUPER_ADMIN");
  const rows = await prisma.pilotRequest.findMany({ orderBy: { createdAt: "desc" }, take: 200 });
  return (
    <>
      <PageHeader kicker="Growth" title="Pilot requests" subtitle="People who asked for a free pilot on the home page, newest first. Reply to them by email." />
      {rows.length === 0 ? (
        <Empty title="No requests yet" body="When someone asks for a pilot on the home page, it appears here." />
      ) : (
        <Card pad={false}>
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>Received</th><th>Name</th><th>Organisation</th><th>Type</th><th>Size</th><th>Email</th><th>Note</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap text-ink-500">{fmtDate(r.createdAt)}</td>
                    <td className="font-semibold">{r.name}</td>
                    <td>{r.organisation}</td>
                    <td><Badge>{ORG_LABEL[r.orgType]}</Badge></td>
                    <td className="text-ink-500">{r.size ?? "—"}</td>
                    <td><a className="text-brand-700 hover:underline" href={`mailto:${r.email}`}>{r.email}</a></td>
                    <td className="max-w-xs whitespace-pre-wrap break-words text-ink-600">{r.note ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
