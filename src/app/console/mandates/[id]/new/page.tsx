import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { MANDATE_ROLES } from "@/lib/access";
import { requireAccess } from "@/lib/auth";
import { fieldLists, required } from "@/lib/field/lists";
import { mandateFor } from "@/lib/field/mandates";
import { companyToday } from "@/lib/people/access";
import PersonForm from "@/components/PersonForm";
import { PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Add a person" };

export default async function NewPerson({ params }: { params: { id: string } }) {
  const u = await requireAccess("FIELD", "MANAGE", ...MANDATE_ROLES), m = await mandateFor(u, params.id, await companyToday());
  if (!m) notFound();
  if (m.status !== "OPEN") redirect(`/console/mandates/${m.id}`);
  const [items, need] = await Promise.all([fieldLists(), required()]), on = (kind: string) => items.filter((i) => i.kind === kind && !i.off).map(({ id, name }) => ({ id, name }));
  return (
    <>
      <PageHeader kicker={<Link href={`/console/mandates/${m.id}`} className="hover:underline">{m.lender}, {m.city}</Link>} title="Add a person" />
      <div className="max-w-3xl"><PersonForm mandateId={m.id} required={need} states={on("STATE")} agencies={on("AGENCY")} cities={[...new Set(on("CITY").map((c) => c.name))]} /></div>
    </>
  );
}
