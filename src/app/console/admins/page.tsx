import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import ResetPasswordButton from "@/components/ResetPasswordButton";
import { Badge, Card, PageHeader, fmtDate } from "@/components/ui";
import { createAdmin, resetPassword, toggleUser } from "../actions";

export const dynamic = "force-dynamic";

export default async function Admins() {
  const me = await requireRole("SUPER_ADMIN");
  const [admins, colleges] = await Promise.all([
    prisma.user.findMany({ where: { role: { in: ["SUPER_ADMIN", "COLLEGE_ADMIN"] } }, orderBy: [{ role: "asc" }, { name: "asc" }], include: { college: { select: { name: true } } } }),
    prisma.college.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
  ]);
  return (
    <>
      <PageHeader kicker="Access control" title="Administrators" subtitle="Super Admins have full platform control. College Admins can only see and manage their own institution." />
      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <Card pad={false}>
          <table className="table">
            <thead><tr><th>Name</th><th>Role</th><th>Institution</th><th>Last login</th><th>Status</th><th /></tr></thead>
            <tbody>
              {admins.map((a) => (
                <tr key={a.id}>
                  <td><div className="font-semibold">{a.name}</div><div className="text-xs text-ink-400">{a.email ?? ""}</div></td>
                  <td>{a.role === "SUPER_ADMIN" ? <Badge tone="dark">Super Admin</Badge> : <Badge tone="brand">College Admin</Badge>}</td>
                  <td className="text-sm">{a.college?.name ?? "—"}</td>
                  <td className="text-xs text-ink-500">{fmtDate(a.lastLoginAt)}</td>
                  <td>{a.active ? <Badge tone="green">active</Badge> : <Badge tone="red">disabled</Badge>}</td>
                  <td className="whitespace-nowrap text-right">
                    {a.id !== me.id && (
                      <span className="inline-flex gap-2">
                        <ResetPasswordButton action={resetPassword.bind(null, a.id)} />
                        <ActionButton action={toggleUser.bind(null, a.id)} confirm="Change this administrator's access?">{a.active ? "Disable" : "Enable"}</ActionButton>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card title="Add administrator" className="h-fit">
          <ActionForm action={createAdmin} className="space-y-3">
            <div><label className="label">Name</label><input name="name" className="input" required /></div>
            <div><label className="label">Email</label><input name="email" type="email" className="input" required /></div>
            <div><label className="label">Role</label><select name="role" className="input"><option value="COLLEGE_ADMIN">College Admin</option><option value="SUPER_ADMIN">Super Admin</option></select></div>
            <div><label className="label">College (for College Admins)</label><select name="collegeId" className="input"><option value="">—</option>{colleges.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
            <div><label className="label">Password (optional)</label><input name="password" type="password" className="input" placeholder="Leave blank to generate" autoComplete="new-password" /></div>
            <Submit>Create administrator</Submit>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
