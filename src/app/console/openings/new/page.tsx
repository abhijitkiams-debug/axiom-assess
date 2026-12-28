import Link from "next/link";
import { HIRING_ROLES } from "@/lib/access";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import OpeningForm from "@/components/OpeningForm";
import { Card, Empty, PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "New job" };

export default async function NewOpening() {
  await requireRole(...HIRING_ROLES);
  const roles = await prisma.jobRole.count({ where: { active: true } });
  return (
    <>
      <PageHeader title="New job" subtitle="It stays a draft until you open it. Its tests and interviews can come later." actions={<Link href="/console/openings" className="btn-ghost">Openings</Link>} />
      {roles === 0
        ? <Empty title="Add a job role first" body="Every job belongs to one, such as Accounts or Engineering." action={<Link href="/console/candidates/roles" className="btn-primary">Job roles</Link>} />
        : <Card><OpeningForm /></Card>}
    </>
  );
}
