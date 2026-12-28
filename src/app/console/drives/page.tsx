import Link from "next/link";
import { prisma } from "@/lib/db";
import { collegeScope, requireRole } from "@/lib/auth";
import { isHiringAdmin } from "@/lib/access";
import { ActionForm, Submit } from "@/components/forms";
import { Badge, Card, Empty, PageHeader, fmtDate } from "@/components/ui";
import { createDrive } from "../drive-actions";
import { DRIVE_TONE } from "@/lib/drives";

export const dynamic = "force-dynamic";

/** hiring-drives Part 2: one drive per job role across colleges. College Admins see drives that include their college, read-only. */
export default async function Drives() {
  const u = await requireRole("SUPER_ADMIN", "HR", "COLLEGE_ADMIN");
  const scope = collegeScope(u);
  const hr = isHiringAdmin(u);
  const [drives, roles, colleges] = await Promise.all([
    prisma.drive.findMany({
      where: { opening: null, ...(scope && { colleges: { some: { collegeId: scope } } }) }, // a job's rounds are under Openings
      orderBy: { createdAt: "desc" },
      include: { role: { select: { name: true } }, colleges: { include: { college: { select: { code: true } } } }, _count: { select: { rounds: true } } },
    }),
    hr ? prisma.jobRole.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [],
    hr ? prisma.college.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [],
  ]);
  return (
    <>
      <PageHeader kicker="Hiring" title="Drives" subtitle="One drive per role: rounds in order, shortlists between them." />
      <div className={hr ? "grid gap-6 xl:grid-cols-[1fr_380px]" : ""}>
        {drives.length === 0 ? <Empty title="No drives yet" body={hr ? "Create a drive for a role, then add its rounds." : "Drives that include your college show here."} /> : (
          <Card pad={false}>
            <div className="overflow-x-auto">
              <table className="table">
                <thead><tr><th>Drive</th><th>Role</th><th>Colleges</th><th className="text-right">Rounds</th><th>Status</th><th>Created</th></tr></thead>
                <tbody>
                  {drives.map((d) => (
                    <tr key={d.id}>
                      <td><Link href={`/console/drives/${d.id}`} className="font-semibold hover:underline">{d.title}</Link></td>
                      <td>{d.role.name}</td>
                      <td className="text-xs">{d.colleges.map((c) => c.college.code).join(", ")}</td>
                      <td className="text-right tabular-nums">{d._count.rounds}</td>
                      <td><Badge tone={DRIVE_TONE[d.status]}>{d.status.toLowerCase()}</Badge></td>
                      <td className="text-xs">{fmtDate(d.createdAt, false)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
        {hr && (
          <Card title="New drive">
            {roles.length === 0 ? (
              <p className="text-sm text-ink-500">Add a job role first under <Link href="/console/candidates/roles" className="font-semibold text-brand-700 hover:underline">Candidates → Job roles</Link>.</p>
            ) : (
              <ActionForm action={createDrive} className="space-y-3">
                <div><label className="label" htmlFor="d-title">Title</label><input id="d-title" name="title" className="input" required minLength={2} maxLength={120} placeholder="SDE campus drive 2027" /></div>
                <div><label className="label" htmlFor="d-role">Role</label>
                  <select id="d-role" name="roleId" className="input" required>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></div>
                <fieldset>
                  <legend className="label">Colleges</legend>
                  <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-ink-100 p-2">
                    {colleges.map((c) => <label key={c.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="colleges" value={c.id} /> {c.name}</label>)}
                  </div>
                </fieldset>
                <Submit>Create drive</Submit>
              </ActionForm>
            )}
          </Card>
        )}
      </div>
    </>
  );
}
