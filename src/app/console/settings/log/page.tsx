import Link from "next/link";
import { Badge, Card, fmtDate, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { hidesAsker } from "@/lib/desks/questions";
import { PLAN } from "@/lib/plan/rules";

export const dynamic = "force-dynamic";
export const metadata = { title: "Log" };

export default async function Log() {
  await requireRole("SUPER_ADMIN");
  const logs = await prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 40 });
  const actors = new Map((await prisma.user.findMany({ where: { id: { in: logs.map((l) => l.actorId!).filter(Boolean) } }, select: { id: true, email: true } })).map((u) => [u.id, u.email]));
  return (
    <>
      <PageHeader kicker={<Link href="/console/settings#log" className="hover:underline">Settings</Link>} title="Log" subtitle="The latest 40 things done." />
      <Card pad={false} className="min-w-0">
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Log">
          <table className="table">
            <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Entity</th></tr></thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="whitespace-nowrap text-xs text-ink-500">{fmtDate(l.createdAt)}</td>
                  <td className="text-xs">{hidesAsker(l) ? "Someone, privately" : l.actorId === PLAN ? "The hiring plan" : (l.actorId && actors.get(l.actorId)) ?? "system"}</td>
                  <td><Badge>{l.action}</Badge></td>
                  <td className="text-xs text-ink-500">{l.entity} <span className="font-mono text-ink-400">{l.entityId?.slice(-8)}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
