import Link from "next/link";
import { notFound } from "next/navigation";
import { HIRING_ROLES, isHiringAdmin } from "@/lib/access";
import { requireAccess } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { startsOpenings } from "@/lib/openings/reach";
import OpeningForm from "@/components/OpeningForm";
import { Card, Empty, PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "New job" };

export default async function NewOpening() {
  const u = await requireAccess("OPENINGS", "MANAGE", ...HIRING_ROLES);
  if (!startsOpenings(u)) notFound();
  const roles = await prisma.jobRole.count({ where: { active: true } });
  return (
    <>
      <PageHeader title="New job" subtitle="It stays a draft until you open it. Its tests and interviews can come later." actions={<Link href="/console/openings" className="btn-ghost">Openings</Link>} />
      {roles === 0
        ? <Empty title="Add a job role first" body="Every job belongs to one, such as Accounts or Engineering." action={isHiringAdmin(u) ? <Link href="/console/candidates/roles" className="btn-primary">Job roles</Link> : undefined} />
        : <Card><OpeningForm /></Card>}
    </>
  );
}
