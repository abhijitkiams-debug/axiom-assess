import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { isSuperAdmin } from "@/lib/access";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import ResetPasswordButton from "@/components/ResetPasswordButton";
import { Badge, Card, PageHeader, fmtDate } from "@/components/ui";
import { resetPassword } from "../actions";
import { changeStaffRoleForm, createStaffUser, setUserActive } from "../people-actions";

export const dynamic = "force-dynamic";

const ROLES = [
  ["SUPER_ADMIN", "Super Admin"],
  ["HR", "HR"],
  ["INTERVIEWER", "Interviewer"],
  ["VIEWER", "Viewer"],
  ["COLLEGE_ADMIN", "College Admin"],
] as const;
const roleLabel = (r: string) => ROLES.find(([v]) => v === r)?.[1] ?? r;

export default async function Users() {
  const me = await requireRole("SUPER_ADMIN");
  const [users, colleges] = await Promise.all([
    prisma.user.findMany({ where: { role: { not: "CANDIDATE" } }, orderBy: [{ role: "asc" }, { name: "asc" }], include: { college: { select: { name: true } } } }),
    prisma.college.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
  ]);
  const collegeOptions = colleges.map((c) => <option key={c.id} value={c.id}>{c.name}</option>);
  return (
    <>
      <PageHeader kicker="Access control" title="Users" subtitle="Staff accounts and their roles. Super Admins have full platform control; College Admins see only their own institution." />
      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <Card pad={false}>
          <table className="table">
            <thead><tr><th>Name</th><th>Role</th><th>Institution</th><th>Last login</th><th>Status</th><th /></tr></thead>
            <tbody>
              {users.map((a) => (
                <tr key={a.id}>
                  <td><div className="font-semibold">{a.name}</div><div className="text-xs text-ink-400">{a.email ?? ""}</div></td>
                  <td><Badge tone={isSuperAdmin(a) ? "dark" : "brand"}>{roleLabel(a.role)}</Badge></td>
                  <td className="text-sm">{a.college?.name ?? "—"}</td>
                  <td className="text-xs text-ink-500">{fmtDate(a.lastLoginAt)}</td>
                  <td>{a.active ? <Badge tone="green">active</Badge> : <Badge tone="red">disabled</Badge>}</td>
                  <td className="text-right">
                    {a.id !== me.id && (
                      <div className="flex flex-col items-end gap-2">
                        <ActionForm action={changeStaffRoleForm} className="inline-flex gap-2">
                          <input type="hidden" name="userId" value={a.id} />
                          <select name="role" defaultValue={a.role} className="input" aria-label={`Role for ${a.name}`}>{ROLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                          <select name="collegeId" defaultValue={a.collegeId ?? ""} className="input" aria-label={`College for ${a.name} (College Admin only)`}><option value="">—</option>{collegeOptions}</select>
                          <Submit className="btn-outline btn-sm">Change</Submit>
                        </ActionForm>
                        <span className="inline-flex gap-2">
                          <ResetPasswordButton action={resetPassword.bind(null, a.id)} />
                          <ActionButton action={setUserActive.bind(null, a.id, !a.active)} confirm={a.active ? "Deactivate this user?" : "Activate this user?"}>{a.active ? "Deactivate" : "Activate"}</ActionButton>
                        </span>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card title="Add user" className="h-fit">
          <ActionForm action={createStaffUser} className="space-y-3">
            <div><label className="label">Name</label><input name="name" className="input" required /></div>
            <div><label className="label">Email</label><input name="email" type="email" className="input" required /></div>
            <div><label className="label">Role</label><select name="role" className="input" defaultValue="HR">{ROLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
            <div><label className="label">College (for College Admins)</label><select name="collegeId" className="input"><option value="">—</option>{collegeOptions}</select></div>
            <div><label className="label">Password (optional)</label><input name="password" type="password" className="input" placeholder="Leave blank to generate" autoComplete="new-password" /></div>
            <Submit>Create user</Submit>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
