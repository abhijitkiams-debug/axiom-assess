import Link from "next/link";
import { notFound } from "next/navigation";
import { HIRING_ROLES } from "@/lib/access";
import { requireAccess } from "@/lib/auth";
import { PROFILES, profileConsent } from "@/lib/candidates/site";
import { settingsOf } from "@/lib/candidates/told";
import { companyId, prisma } from "@/lib/db";
import { startsOpenings } from "@/lib/openings/reach";
import { companyToday } from "@/lib/people/access";
import { getBaseUrl } from "@/lib/settings";
import CopyLink from "@/components/CopyLink";
import FormSettings from "@/components/FormSettings";
import { PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Application form" };

export default async function CompanyForm({ searchParams: s }: { searchParams: { saved?: string } }) {
  const u = await requireAccess("OPENINGS", "MANAGE", ...HIRING_ROLES);
  if (!startsOpenings(u)) notFound();
  const [rows, company, base, today] = await Promise.all([settingsOf(null), prisma.company.findUniqueOrThrow({ where: { id: companyId() }, select: { name: true, slug: true } }), getBaseUrl(), companyToday()]);
  const open = !rows.some((r) => r.key === PROFILES && r.rule === "OFF");
  return (
    <>
      <PageHeader title="Application form" subtitle="What everyone who applies is asked. A job can ask for more, or less, on its own page." actions={<Link href="/console/openings" className="btn-ghost">Openings</Link>} />
      {s.saved && <p role="status" className="mb-6 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Saved.</p>}
      <div className="mb-6 flex flex-wrap gap-2">
        <CopyLink url={`${base}/c/${company.slug}/jobs`} label="Copy the jobs page’s address" copied="Address copied" />
        {open && <CopyLink url={`${base}/c/${company.slug}/profile`} label="Copy the profile page’s address" copied="Address copied" />}
      </div>
      <FormSettings key={JSON.stringify(rows)} rows={rows} job={null} profiles={open} consent={profileConsent(company.name)} today={today} />
    </>
  );
}
