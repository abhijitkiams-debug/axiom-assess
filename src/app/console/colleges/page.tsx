import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { HIRING_ROLES, isSuperAdmin } from "@/lib/access";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import { Badge, Card, PageHeader } from "@/components/ui";
import { saveCollege, toggleCollege } from "../actions";

export const dynamic = "force-dynamic";

function CollegeFields({ c }: { c?: { id: string; name: string; code: string; city: string | null; departments: string[]; batches: string[]; placementContactName: string | null; placementContactEmail: string | null } }) {
  return (
    <>
      {c && <input type="hidden" name="id" value={c.id} />}
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
        <div><label className="label">Name</label><input name="name" className="input" defaultValue={c?.name} required /></div>
        <div><label className="label">Code</label><input name="code" className="input uppercase" defaultValue={c?.code} required maxLength={12} /></div>
      </div>
      <div><label className="label">City</label><input name="city" className="input" defaultValue={c?.city ?? ""} /></div>
      <div><label className="label">Branches (comma separated)</label><input name="departments" className="input" defaultValue={c?.departments.join(", ")} /></div>
      <div><label className="label">Batches (comma separated)</label><input name="batches" className="input" defaultValue={c?.batches.join(", ")} /></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label">Placement contact name</label><input name="placementContactName" className="input" maxLength={120} defaultValue={c?.placementContactName ?? ""} /></div>
        <div><label className="label">Placement contact email</label><input name="placementContactEmail" type="email" className="input" maxLength={200} defaultValue={c?.placementContactEmail ?? ""} /></div>
      </div>
    </>
  );
}

export default async function Colleges() {
  const user = await requireRole(...HIRING_ROLES);
  const colleges = await prisma.college.findMany({
    orderBy: { name: "asc" },
    include: { _count: { select: { users: { where: { role: "CANDIDATE" } }, assignments: true } }, users: { where: { role: "COLLEGE_ADMIN" }, select: { name: true, email: true } } },
  });
  return (
    <>
      <PageHeader kicker="Organisations" title="Organisations" subtitle="The organisations you hire from, with their branches, batches and admins." />
      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="space-y-4">
          {colleges.map((c) => (
            <details key={c.id} className="card group p-0">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-5">
                <div>
                  <div className="flex items-center gap-2"><span className="font-semibold">{c.name}</span><Badge>{c.code}</Badge>{!c.active && <Badge tone="red">inactive</Badge>}</div>
                  <div className="mt-1 text-xs text-ink-500">{c.city ?? "—"} · {c._count.users} candidates · {c._count.assignments} assignments · admins: {c.users.map((x) => x.email).join(", ") || "none"}</div>
                  <div className="mt-2 flex flex-wrap gap-1">{c.departments.map((d) => <Badge key={d} tone="brand">{d}</Badge>)}{c.batches.map((b) => <Badge key={b}>{b}</Badge>)}</div>
                </div>
                <span className="text-xs font-semibold text-brand-600 group-open:hidden">Edit</span>
              </summary>
              <div className="border-t border-ink-100 p-5">
                <ActionForm action={saveCollege} className="space-y-3">
                  <CollegeFields c={c} />
                  <div className="flex gap-2"><Submit>Save organisation</Submit>{isSuperAdmin(user) && <ActionButton className="btn-outline" action={toggleCollege.bind(null, c.id)} confirm={c.active ? "Deactivate this organisation?" : "Activate this organisation?"}>{c.active ? "Deactivate" : "Activate"}</ActionButton>}</div>
                </ActionForm>
              </div>
            </details>
          ))}
        </div>
        <Card title="Add organisation" className="h-fit">
          <ActionForm action={saveCollege} className="space-y-3">
            <CollegeFields />
            <Submit>Create organisation</Submit>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
