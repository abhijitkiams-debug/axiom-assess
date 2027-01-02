import Link from "next/link";
import { notFound } from "next/navigation";
import { HIRING_ROLES } from "@/lib/access";
import { requireAccess } from "@/lib/auth";
import { settingsOf } from "@/lib/candidates/told";
import { companyId, prisma } from "@/lib/db";
import { consentFor } from "@/lib/openings/apply";
import { openingFor } from "@/lib/openings/openings";
import { reachesOpening } from "@/lib/openings/reach";
import { companyToday } from "@/lib/people/access";
import FormSettings from "@/components/FormSettings";
import { PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Application form" };

export default async function JobForm({ params, searchParams: s }: { params: { id: string }; searchParams: { saved?: string } }) {
  const u = await requireAccess("OPENINGS", "MANAGE", ...HIRING_ROLES);
  const o = await openingFor(params.id);
  if (!o || o.mandate || !(await reachesOpening(u, o.id, "MANAGE"))) notFound(); // nobody applies to a mandate's job by themselves
  const [rows, company, today] = await Promise.all([settingsOf(o.id), prisma.company.findUniqueOrThrow({ where: { id: companyId() }, select: { name: true } }), companyToday()]);
  return (
    <>
      <PageHeader title="Application form" subtitle={`What people who apply for ${o.drive.title} are asked. Changes here are for this job only.`} actions={<Link href={`/console/openings/${o.id}`} className="btn-ghost">Back to the job</Link>} />
      {s.saved && <p role="status" className="mb-6 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Saved.</p>}
      <FormSettings key={JSON.stringify(rows)} rows={rows} job={{ id: o.id, takes: o.takes }} profiles consent={consentFor(company.name)} today={today} />
    </>
  );
}
