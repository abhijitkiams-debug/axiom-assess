import Link from "next/link";
import { redirect } from "next/navigation";
import { HIRING_ROLES } from "@/lib/access";
import { requireRole } from "@/lib/auth";
import { fieldLists } from "@/lib/field/lists";
import { fieldOn } from "@/lib/field/reach";
import { companyToday } from "@/lib/people/access";
import MandateForm from "@/components/MandateForm";
import { Empty, PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "New mandate" };

export default async function NewMandate() {
  await requireRole(...HIRING_ROLES);
  if (!(await fieldOn())) redirect("/console/mandates");
  const items = await fieldLists(), lacks = (["LENDER", "CITY"] as const).filter((k) => !items.some((i) => i.kind === k && !i.off)).map((k) => (k === "LENDER" ? "lender" : "city"));
  return (
    <>
      <PageHeader kicker={<Link href="/console/mandates" className="hover:underline">Mandates</Link>} title="New mandate" subtitle="One city, one lender. Its rounds are ready as soon as you save it." />
      {lacks.length > 0 ? <Empty title={`Add a ${lacks.join(" and a ")} first`} body="A mandate is for one lender in one city, both from your lists." action={<Link href="/console/mandates/setup" className="btn-primary">Setup</Link>} /> : <MandateForm today={await companyToday()} />}
    </>
  );
}
