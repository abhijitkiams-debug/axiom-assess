import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { PAGE } from "@/lib/people/access";
import { FIXED } from "@/lib/roles/fixed";
import { listRoles, makeStarters } from "@/lib/roles/roles";
import { listUsers } from "@/lib/roles/users";
import { Badge, Card, cx, Empty, fmtDate, PageHeader, Pager, pageOf, Tabs } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Users" };

const CELL = "max-md:block max-md:!border-0 max-md:!py-0.5"; // as on the Openings page

export default async function Users({ searchParams: s }: { searchParams: { q?: string; role?: string; page?: string; saved?: string } }) {
  const me = await requireRole("SUPER_ADMIN");
  await makeStarters(me);
  const made = await listRoles(), choices = [...made.map((r) => [`made:${r.id}`, r.name]), ...FIXED.map((r) => [r.key, r.name])];
  const q = typeof s.q === "string" ? s.q.slice(0, 120) : "", role = choices.find(([v]) => v === s.role)?.[0] ?? "", page = pageOf(s.page);
  const { rows, total } = await listUsers({ q, role, page });
  return (
    <>
      <PageHeader title="Users" subtitle="Who signs in to work here, and what their role opens. Candidates and employees without a role aren’t on this page." actions={<Link href="/console/admins/new" className="btn-primary">Add user</Link>} />
      <Tabs items={[{ href: "/console/admins", label: "Users" }, { href: "/console/admins/roles", label: "Roles" }]} active="Users" />
      {s.saved && <p role="status" className="mb-6 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Saved. They are an employee only now, so they aren’t on this page.</p>}
      <form role="search" className="mb-4 flex flex-wrap items-end gap-2">
        <label className="block min-w-0 flex-1 basis-56"><span className="label">Search</span><input key={q} name="q" type="search" defaultValue={q} className="input" placeholder="Name or email" maxLength={120} /></label>
        <label className="block min-w-0 flex-1 basis-40 sm:flex-none"><span className="label">Role</span><select key={role} name="role" defaultValue={role} className="input"><option value="">All roles</option>{choices.map(([v, name]) => <option key={v} value={v}>{name}</option>)}</select></label>
        <button className="btn-dark">Show</button>
      </form>
      {rows.length === 0 ? <Empty title="Nobody matches" body="Try another name, email or role." action={<Link href="/console/admins" className="btn-outline">Show everyone</Link>} /> : (
        <Card pad={false}>
          <table className="table block md:table">
            <thead className="sr-only md:not-sr-only md:table-header-group"><tr><th scope="col">Name</th><th scope="col">Role</th><th scope="col">Whose records</th><th scope="col">Last sign-in</th><th scope="col">Status</th></tr></thead>
            <tbody className="block divide-y divide-ink-100 md:table-row-group md:divide-y-0">
              {rows.map((u) => (
                <tr key={u.id} className="block px-1 py-2.5 md:table-row md:p-0">
                  <td className={CELL}><Link href={`/console/admins/${u.id}`} className="break-words font-semibold hover:underline">{u.name}</Link><div className="break-all text-xs text-ink-500">{u.email}</div></td>
                  <td className={cx(CELL, "text-sm")}>{u.roleName}</td>
                  <td className={cx(CELL, "text-sm text-ink-500")}>{u.reach}</td>
                  <td className={cx(CELL, "text-sm text-ink-500")}><span className="md:hidden">Last sign-in: </span>{u.lastLoginAt ? fmtDate(u.lastLoginAt) : "Never"}</td>
                  <td className={cx(CELL, "max-md:!pt-1.5")}><Badge tone={u.active ? "green" : "red"}>{u.active ? "Active" : "Deactivated"}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      <Pager page={page} total={total} size={PAGE} link={(p) => `/console/admins?${new URLSearchParams({ ...(q && { q }), ...(role && { role }), page: String(p) })}`} />
    </>
  );
}
