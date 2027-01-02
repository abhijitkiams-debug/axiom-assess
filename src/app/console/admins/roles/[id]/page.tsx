import Link from "next/link";
import { notFound } from "next/navigation";
import { isId } from "@/lib/access";
import { requireRole } from "@/lib/auth";
import { fixedRole, madeId } from "@/lib/roles/fixed";
import { findRole } from "@/lib/roles/roles";
import { listUsers } from "@/lib/roles/users";
import { removeMadeRole } from "../../../role-actions";
import { ActionForm, Submit } from "@/components/forms";
import RoleForm from "@/components/RoleForm";
import { Card, PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Role" };

const made = (id: string | null) => (id && isId(id) ? findRole(id) : null);

/** "new" (`from`: the role it copies), one of Axiom's own by its name in the code, or a company's own. */
export default async function Role({ params, searchParams: s }: { params: { id: string }; searchParams: { from?: string } }) {
  await requireRole("SUPER_ADMIN");
  const head = (title: string, subtitle?: string, copy?: string) => (
    <PageHeader kicker={<Link href="/console/admins/roles" className="hover:underline">Roles</Link>} title={title} subtitle={subtitle} actions={copy && <Link href={`/console/admins/roles/new?from=${encodeURIComponent(copy)}`} className="btn-outline">Copy</Link>} />
  );
  if (params.id === "new") {
    const key = typeof s.from === "string" ? s.from : "", own = await made(madeId(key)), axiom = fixedRole(key), from = own ?? axiom?.copy, name = own?.name ?? axiom?.name;
    return (
      <>
        {head("New role", from ? `A copy of ${name}. Change what you need.` : "Choose what it opens. Everything starts shut.")}
        <Card pad={false} className="max-w-3xl"><RoleForm role={{ name: from ? `${name} copy`.slice(0, 60) : "", levels: from?.levels ?? {}, ticks: from?.ticks ?? [] }} /></Card>
      </>
    );
  }
  const fixed = fixedRole(params.id);
  if (fixed) return (
    <>
      {head(fixed.name, fixed.opens, fixed.copy ? fixed.key : undefined)}
      <Card className="max-w-3xl"><p className="text-sm text-ink-700">{fixed.copy ? "This is one of Axiom’s own roles and stays as it is. To change something, copy it and change the copy." : "This role can’t be changed or copied, so there is always someone who can open everything."}</p></Card>
    </>
  );
  const role = await made(params.id);
  if (!role) notFound();
  const { rows } = role.people ? await listUsers({ q: "", role: `made:${role.id}`, page: 1 }) : { rows: [] };
  return (
    <>
      {head(role.name, undefined, `made:${role.id}`)}
      <div className="grid items-start gap-6 lg:grid-cols-3">
        <Card pad={false} className="lg:col-span-2"><RoleForm role={role} /></Card>
        <Card title="Who has it">
          {rows.length ? (
            <>
              <ul className="space-y-1.5 text-sm">{rows.slice(0, 10).map((u) => <li key={u.id}><Link href={`/console/admins/${u.id}`} className="break-words text-brand-700 hover:underline">{u.name}</Link></li>)}</ul>
              {role.people > 10 && <Link href={`/console/admins?role=${encodeURIComponent(`made:${role.id}`)}`} className="mt-3 block text-sm font-medium text-brand-700 hover:underline">All {role.people}</Link>}
            </>
          ) : (
            <ActionForm action={removeMadeRole}>
              <input type="hidden" name="id" value={role.id} />
              <p className="mb-4 text-sm text-ink-500">Nobody yet.</p>
              <Submit className="btn-outline btn-sm" confirm={`Remove the role ${role.name}?`}>Remove this role</Submit>
            </ActionForm>
          )}
        </Card>
      </div>
    </>
  );
}
