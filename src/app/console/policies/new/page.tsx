import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireMover } from "@/lib/people/guard";
import PolicyForm from "@/components/PolicyForm";
import { Card, PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "New policy" };

export default async function NewPolicy() {
  const { viewer } = await requireMover("LETTERS");
  const groups = await prisma.peopleGroup.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } });
  return (
    <>
      <PageHeader title="New policy" subtitle="It stays a draft until you publish it." actions={<Link href="/console/policies" className="btn-ghost">Policies</Link>} />
      <Card><PolicyForm groups={groups} today={viewer.today} draft={{ body: "", fileName: null, startsOn: viewer.today, mustAccept: true, days: 14, again: true, reviewOn: null }} /></Card>
    </>
  );
}
