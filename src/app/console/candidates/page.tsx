import Link from "next/link";
import { prisma } from "@/lib/db";
import { candidateWhere } from "@/lib/students";
import { isHiringAdmin, manages } from "@/lib/access";
import { requireAccess } from "@/lib/auth";
import { attemptsIn } from "@/lib/drive-access";
import { collegesIn, ownCollege, sightOf } from "@/lib/sight";
import ImportCandidates from "@/components/ImportCandidates";
import { SelectPage, SendSelected } from "@/components/SendCredentials";
import ResetPasswordButton from "@/components/ResetPasswordButton";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";
import { resetPassword, saveMyCollegeContact, toggleUser } from "../actions";

export const dynamic = "force-dynamic";
const PAGE = 50;

export default async function Candidates({ searchParams }: { searchParams: { q?: string; college?: string; dept?: string; batch?: string; role?: string; page?: string } }) {
  const u = await requireAccess("CANDIDATES", "SEE", "SUPER_ADMIN", "HR", "COLLEGE_ADMIN");
  const scope = sightOf(u), own = ownCollege(scope);
  const edits = !!own || manages(u, "CANDIDATES");
  const page = Math.max(1, Number(searchParams.page) || 1);
  const q = searchParams.q?.trim();
  const filter = { q, college: searchParams.college, dept: searchParams.dept, batch: searchParams.batch, role: searchParams.role };
  const where = candidateWhere(scope, { ...filter, jobRole: filter.role || undefined });
  const [total, rows, jobRoles, colleges] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({ where, orderBy: { name: "asc" }, skip: (page - 1) * PAGE, take: PAGE, include: { college: { select: { code: true } }, jobRoles: { select: { role: { select: { name: true } } } }, _count: { select: { attempts: { where: await attemptsIn(scope) } } } } }),
    prisma.jobRole.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.college.findMany({ where: collegesIn(scope), orderBy: { name: "asc" }, select: { id: true, name: true, code: true, active: true, departments: true, batches: true, placementContactName: true, placementContactEmail: true } }),
  ]);
  const depts = Array.from(new Set(colleges.flatMap((c) => c.departments)));
  const batches = Array.from(new Set(colleges.flatMap((c) => c.batches)));
  const qs = (p: number) => `?${new URLSearchParams({ ...(searchParams as Record<string, string>), page: String(p) })}`;
  return (
    <>
      <PageHeader kicker="People" title="Candidates" subtitle={`${total.toLocaleString()} candidate(s)${own ? " at your organisation" : scope ? " that you can open" : " across all organisations"}.`} actions={isHiringAdmin(u) ? <Link href="/console/candidates/roles" className="btn-outline btn-sm">Job roles</Link> : undefined} />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          <form className="card flex flex-wrap items-end gap-3 p-4">
            <div className="min-w-[200px] flex-1"><label className="label">Search</label><input name="q" defaultValue={q} className="input" placeholder="Name, email, roll number or login ID" /></div>
            {!own && <div><label className="label">Organisation</label><select name="college" defaultValue={searchParams.college} className="input"><option value="">All</option>{colleges.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>}
            <div><label className="label">Branch</label><select name="dept" defaultValue={searchParams.dept} className="input"><option value="">All</option>{depts.map((d) => <option key={d}>{d}</option>)}</select></div>
            <div><label className="label">Batch</label><select name="batch" defaultValue={searchParams.batch} className="input"><option value="">All</option>{batches.map((d) => <option key={d}>{d}</option>)}</select></div>
            {jobRoles.length > 0 && <div><label className="label">Role</label><select name="role" defaultValue={searchParams.role} className="input"><option value="">All</option>{jobRoles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></div>}
            <button className="btn-dark">Filter</button>
          </form>
          {edits && rows.length > 0 && <SendSelected key={JSON.stringify(filter)} total={total} onPage={rows.length} filter={filter} canDelete={isHiringAdmin(u)} />}
          {rows.length === 0 ? <Empty title="No candidates match" body="Clear the filters, or import an Excel or CSV sheet to add candidates." /> : (
            <Card pad={false}>
              <div className="overflow-x-auto">
                <table className="table">
                  <thead><tr>{edits && <th className="w-8"><SelectPage /></th>}<th>Name</th><th>Organisation</th><th>Roles</th><th>Branch · Batch</th><th>Login ID</th><th>Roll</th><th className="text-right">Attempts</th><th>Status</th><th /></tr></thead>
                  <tbody>
                    {rows.map((c) => (
                      <tr key={c.id}>
                        {edits && <td><input type="checkbox" name="sel" value={c.id} form="send-sel" aria-label={`Select ${c.name}`} /></td>}
                        <td><Link href={`/console/candidates/${c.id}`} className="font-semibold hover:underline">{c.name}</Link><div className="text-xs text-ink-400">{c.email ?? ""}</div></td>
                        <td>{c.college?.code}</td>
                        <td className="text-xs">{c.jobRoles.map((j) => j.role.name).sort().join(", ") || "—"}</td>
                        <td className="text-xs">{c.department ?? "—"} · {c.batch ?? "—"}</td>
                        <td className="font-mono text-xs">{c.loginId ?? "—"}</td>
                        <td className="font-mono text-xs">{c.rollNumber ?? "—"}</td>
                        <td className="text-right tabular-nums">{c._count.attempts}</td>
                        <td>{c.active ? <Badge tone="green">active</Badge> : <Badge tone="red">disabled</Badge>}</td>
                        <td className="whitespace-nowrap text-right">
                          <span className="inline-flex gap-2">
                            <ResetPasswordButton action={resetPassword.bind(null, c.id)} />
                            <ActionButton action={toggleUser.bind(null, c.id)} confirm={c.active ? "Disable this candidate?" : "Re-enable this candidate?"}>{c.active ? "Disable" : "Enable"}</ActionButton>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
          {total > PAGE && (
            <div className="flex items-center justify-between text-sm">
              <span className="text-ink-500">Page {page} of {Math.ceil(total / PAGE)}</span>
              <span className="flex gap-2">
                {page > 1 && <Link className="btn-outline btn-sm" href={qs(page - 1)}>← Previous</Link>}
                {page * PAGE < total && <Link className="btn-outline btn-sm" href={qs(page + 1)}>Next →</Link>}
              </span>
            </div>
          )}
        </div>
        {edits && <Card title="Bulk import" className="order-first h-fit xl:order-none">
          <ImportCandidates colleges={colleges.filter((c) => c.active).map(({ id, name, code }) => ({ id, name, code }))} canAdd={isHiringAdmin(u)} />
        </Card>}
        {own && colleges[0] && (
          <Card title="Placement contact" className="h-fit xl:col-start-2">
            <ActionForm action={saveMyCollegeContact} className="space-y-3">
              <div><label className="label" htmlFor="pc-name">Name</label><input id="pc-name" name="placementContactName" className="input" maxLength={120} defaultValue={colleges[0].placementContactName ?? ""} /></div>
              <div><label className="label" htmlFor="pc-email">Email</label><input id="pc-email" name="placementContactEmail" type="email" className="input" maxLength={200} defaultValue={colleges[0].placementContactEmail ?? ""} /></div>
              <Submit>Save contact</Submit>
            </ActionForm>
          </Card>
        )}
      </div>
    </>
  );
}
