import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { opensOf } from "@/lib/modules";
import { FIXED } from "@/lib/roles/fixed";
import { listRoles, makeStarters } from "@/lib/roles/roles";
import { Card, Empty, PageHeader, Tabs } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Roles" };

export default async function Roles({ searchParams: s }: { searchParams: { saved?: string } }) {
  const me = await requireRole("SUPER_ADMIN");
  await makeStarters(me);
  const [made, counts] = await Promise.all([listRoles(), prisma.user.groupBy({ by: ["role"], _count: true })]);
  const line = (r: { href: string; name: string; about: string; people: number; list: string; copy?: string }) => (
    <li key={r.href} className="flex flex-wrap items-center gap-x-6 gap-y-1 px-5 py-3.5">
      <div className="min-w-0 flex-1 basis-64"><Link href={r.href} className="break-words font-semibold hover:underline">{r.name}</Link><p className="text-sm text-ink-500">{r.about}</p></div>
      {r.people ? <Link href={`/console/admins?role=${encodeURIComponent(r.list)}`} className="text-sm tabular-nums text-brand-700 hover:underline">{r.people === 1 ? "1 person" : `${r.people} people`}</Link> : <span className="text-sm text-ink-500">Nobody</span>}
      {r.copy && <Link href={`/console/admins/roles/new?from=${encodeURIComponent(r.copy)}`} aria-label={`Copy ${r.name}`} className="btn-outline btn-sm">Copy</Link>}
    </li>
  );
  return (
    <>
      <PageHeader title="Users" subtitle="A role says which parts of Axiom someone opens. Change a role and everyone who has it changes." actions={<Link href="/console/admins/roles/new" className="btn-primary">New role</Link>} />
      <Tabs items={[{ href: "/console/admins", label: "Users" }, { href: "/console/admins/roles", label: "Roles" }]} active="Roles" />
      {s.saved && <p role="status" className="mb-6 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Saved.</p>}
      <div className="space-y-6">
        {made.length ? (
          <Card title="Your roles" pad={false}><ul className="divide-y divide-ink-100">{made.map((r) => line({ href: `/console/admins/roles/${r.id}`, name: r.name, about: opensOf(r.levels).map((o) => o.name).join(", "), people: r.people, list: `made:${r.id}`, copy: `made:${r.id}` }))}</ul></Card>
        ) : <Empty title="No roles of your own yet" body="Make one, or copy one of Axiom’s below." action={<Link href="/console/admins/roles/new" className="btn-primary">New role</Link>} />}
        <Card title="Axiom’s roles" pad={false}><ul className="divide-y divide-ink-100">{FIXED.map((r) => line({ href: `/console/admins/roles/${r.key}`, name: r.name, about: r.opens, people: counts.find((c) => c.role === r.key)?._count ?? 0, list: r.key, copy: r.copy ? r.key : undefined }))}</ul></Card>
      </div>
    </>
  );
}
