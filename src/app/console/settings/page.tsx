import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { aiEnabled } from "@/lib/ai";
import { ActionForm, Submit } from "@/components/forms";
import { Badge, Card, PageHeader, fmtDate } from "@/components/ui";
import { saveSettings } from "../actions";

export const dynamic = "force-dynamic";

export default async function Settings() {
  await requireRole("SUPER_ADMIN");
  const s = (await prisma.setting.findUnique({ where: { key: "platform" } }))?.value as { name?: string; supportEmail?: string; certificateSignatory?: string } | undefined;
  const logs = await prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 40 });
  const actors = new Map((await prisma.user.findMany({ where: { id: { in: logs.map((l) => l.actorId!).filter(Boolean) } }, select: { id: true, email: true } })).map((u) => [u.id, u.email]));
  return (
    <>
      <PageHeader kicker="Platform" title="Settings" />
      <div className="grid gap-6 xl:grid-cols-[400px_1fr]">
        <div className="space-y-6">
          <Card title="Branding & certificates">
            <ActionForm action={saveSettings} className="space-y-3">
              <div><label className="label">Platform name</label><input name="name" className="input" defaultValue={s?.name ?? "Axiom Assess"} /></div>
              <div><label className="label">Support email</label><input name="supportEmail" type="email" className="input" defaultValue={s?.supportEmail ?? ""} /></div>
              <div><label className="label">Certificate signatory</label><input name="certificateSignatory" className="input" defaultValue={s?.certificateSignatory ?? ""} /></div>
              <Submit>Save settings</Submit>
            </ActionForm>
          </Card>
          <Card title="Integrations">
            <div className="flex items-center justify-between text-sm"><span>Claude AI (profiles, summaries, drafting)</span>{aiEnabled() ? <Badge tone="green">connected</Badge> : <Badge tone="amber">not configured</Badge>}</div>
            <p className="mt-2 text-xs text-ink-500">Set <code className="font-mono">ANTHROPIC_API_KEY</code> in the server environment to enable AI features. Without it, deterministic fallbacks are used.</p>
          </Card>
        </div>
        <Card title="Audit log (latest 40)" pad={false}>
          <table className="table">
            <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Entity</th></tr></thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="whitespace-nowrap text-xs text-ink-500">{fmtDate(l.createdAt)}</td>
                  <td className="text-xs">{(l.actorId && actors.get(l.actorId)) ?? "system"}</td>
                  <td><Badge>{l.action}</Badge></td>
                  <td className="text-xs text-ink-500">{l.entity} <span className="font-mono text-ink-400">{l.entityId?.slice(-8)}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
    </>
  );
}
