import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { HIRING_ROLES } from "@/lib/access";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";
import { addJobRole, setJobRoleActive } from "../../actions";

export const dynamic = "force-dynamic";

/** hiring-drives Part 1: the job roles students opt for. Turning a role off hides it from uploads and pickers; students keep it. */
export default async function JobRoles() {
  await requireRole(...HIRING_ROLES);
  const roles = await prisma.jobRole.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { students: true, plan: true } } } });
  return (
    <>
      <PageHeader kicker={<Link href="/console/candidates" className="hover:underline">Candidates</Link>} title="Job roles" subtitle="Roles candidates apply for. Use these names in the Roles column of the import sheet." />
      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        {roles.length === 0 ? <Empty title="No roles yet" body="Roles you add, such as SDE or Data Analyst, appear here." /> : (
          <Card pad={false} className="min-w-0">
            <div className="relative overflow-x-auto"><table className="table">
              <thead><tr><th>Role</th><th>Hiring plan</th><th className="text-right">Candidates</th><th>Status</th><th><span className="sr-only">Action</span></th></tr></thead>
              <tbody>
                {roles.map((r) => (
                  <tr key={r.id}>
                    <td className="font-medium">{r.name}</td>
                    <td className="whitespace-nowrap"><Link href={`/console/candidates/roles/${r.id}`} className="font-medium text-brand-700 hover:underline">{r._count.plan === 0 ? "Set it up" : r._count.plan === 1 ? "1 round" : `${r._count.plan} rounds`}<span className="sr-only"> for {r.name}</span></Link></td>
                    <td className="text-right">{r._count.students.toLocaleString()}</td>
                    <td>{r.active ? <Badge tone="green">active</Badge> : <Badge>off</Badge>}</td>
                    <td className="text-right">
                      <ActionButton className="btn-ghost btn-sm" action={setJobRoleActive.bind(null, r.id, !r.active)} confirm={r.active ? `Turn off ${r.name}? It leaves imports and pickers. Candidates who have it keep it.` : undefined}>
                        {r.active ? "Turn off" : "Turn on"}
                      </ActionButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          </Card>
        )}
        <Card title="Add a role">
          <ActionForm action={addJobRole} className="space-y-3">
            <div><label className="label" htmlFor="role-name">Name</label><input id="role-name" name="name" className="input" required minLength={2} maxLength={60} placeholder="SDE" /></div>
            <Submit>Add role</Submit>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
