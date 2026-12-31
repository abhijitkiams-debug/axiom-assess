import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { isSuperAdmin } from "@/lib/access";
import { fieldOn } from "@/lib/field/reach";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import ResetPasswordButton from "@/components/ResetPasswordButton";
import { Badge, Card, Field, PageHeader, fmtDate } from "@/components/ui";
import { resetPassword } from "../actions";
import { saveHrAccess } from "../employee-actions";
import { changeStaffRoleForm, createStaffUser, setUserActive } from "../people-actions";

export const dynamic = "force-dynamic";

const ROLES = [
  ["SUPER_ADMIN", "Company Admin"],
  ["HR", "HR"],
  ["INTERVIEWER", "Interviewer"],
  ["VIEWER", "Viewer"],
  ["COLLEGE_ADMIN", "College Admin"],
  ["RECRUITER", "Recruiter"],
] as const;
const roleLabel = (r: string) => ROLES.find(([v]) => v === r)?.[1] ?? r;

export default async function Users() {
  const me = await requireRole("SUPER_ADMIN");
  const [users, colleges] = await Promise.all([
    prisma.user.findMany({ where: { role: { notIn: ["CANDIDATE", "EMPLOYEE"] } }, orderBy: [{ role: "asc" }, { name: "asc" }], include: { college: { select: { name: true } }, employee: { select: { id: true } } } }),
    prisma.college.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
  ]);
  const [grants, places] = await Promise.all([
    prisma.employeeAccess.findMany(),
    prisma.orgItem.findMany({ where: { kind: { in: ["LEGAL_ENTITY", "LOCATION"] } }, orderBy: { name: "asc" }, select: { id: true, name: true, kind: true } }),
  ]);
  const field = await fieldOn(); // without field hiring a recruiter has nothing to open
  const options = (now?: string) => ROLES.filter(([v]) => v !== "RECRUITER" || field || now === v).map(([v, l]) => <option key={v} value={v}>{l}</option>);
  const collegeOptions =colleges.map((c) => <option key={c.id} value={c.id}>{c.name}</option>);
  return (
    <>
      <PageHeader kicker="Access control" title="Users" subtitle="Staff accounts and their roles. Company Admins control everything. College Admins see only their own college." />
      <div className="grid gap-6 2xl:grid-cols-[1fr_360px] [&>*]:min-w-0">
        <Card pad={false} className="overflow-x-auto">
          <table className="table">
            <thead><tr><th>Name</th><th>Role</th><th>College</th><th>Last login</th><th>Status</th><th /></tr></thead>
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
                          <select name="role" defaultValue={a.role} className="input" aria-label={`Role for ${a.name}`}>{options(a.role)}{a.employee && <option value="EMPLOYEE">Employee only</option>}</select>
                          <select name="collegeId" defaultValue={a.collegeId ?? ""} className="input" aria-label={`College for ${a.name} (College Admin only)`}><option value="">—</option>{collegeOptions}</select>
                          <Submit className="btn-outline btn-sm">Change role</Submit>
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
            <div><label className="label">Role</label><select name="role" className="input" defaultValue="HR">{options()}</select></div>
            <div><label className="label">College (for College Admins)</label><select name="collegeId" className="input"><option value="">—</option>{collegeOptions}</select></div>
            <div><label className="label">Password (optional)</label><input name="password" type="password" className="input" placeholder="Leave blank to generate" autoComplete="new-password" /></div>
            <Submit>Create user</Submit>
          </ActionForm>
        </Card>
        <Card title="Employee access for HR" pad={false}>
          <p className="border-b border-ink-100 px-5 py-4 text-sm text-ink-500">Employee records hold addresses, dates of birth and emergency contacts. HR sees none of them until you choose who may.</p>
          <ul className="divide-y divide-ink-100">
            {users.filter((a) => a.role === "HR").map((a) => {
              const g = grants.find((x) => x.userId === a.id);
              const chosen = [...(g?.entityIds ?? []), ...(g?.locationIds ?? [])];
              const now = !g ? "No access" : g.everyone ? "Everyone" : places.filter((x) => chosen.includes(x.id)).map((x) => x.name).join(", ");
              return (
                <li key={a.id}>
                  <details>
                    <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-400"><span className="font-semibold">{a.name}</span><span className="text-ink-500">{now}<span className="ml-3 font-semibold text-brand-600">Change</span></span></summary>
                    <ActionForm action={saveHrAccess} className="px-5 pb-5">
                      <input type="hidden" name="userId" value={a.id} />
                      <Field label={`${a.name} may see`}>
                        <select name="who" className="input max-w-xs" defaultValue={!g ? "none" : g.everyone ? "everyone" : "chosen"}><option value="none">Nobody</option><option value="everyone">Everyone</option><option value="chosen">Only the places chosen below</option></select>
                      </Field>
                      <div className="mt-4 grid gap-4 sm:grid-cols-2">
                        {([["LEGAL_ENTITY", "entity", "Legal entities"], ["LOCATION", "location", "Locations"]] as const).map(([kind, name, label]) => (
                          <fieldset key={kind}>
                            <legend className="label">{label}</legend>
                            {places.filter((x) => x.kind === kind).map((x) => <label key={x.id} className="flex items-center gap-2 py-1 text-sm"><input type="checkbox" name={name} value={x.id} defaultChecked={chosen.includes(x.id)} className="h-4 w-4 accent-brand-600" />{x.name}</label>)}
                            {!places.some((x) => x.kind === kind) && <p className="text-sm text-ink-500">None yet. Add them under Structure.</p>}
                          </fieldset>
                        ))}
                      </div>
                      <p className="mt-3 text-sm text-ink-500">If you choose both, a person must match both.</p>
                      <div className="mt-3"><Submit className="btn-outline">Save access</Submit></div>
                    </ActionForm>
                  </details>
                </li>
              );
            })}
          </ul>
          {!users.some((a) => a.role === "HR") && <p className="px-5 py-4 text-sm text-ink-500">There are no HR users yet.</p>}
        </Card>
      </div>
    </>
  );
}
