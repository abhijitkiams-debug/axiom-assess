import Link from "next/link";
import { redirect } from "next/navigation";
import { isHiringAdmin, MANDATE_ROLES } from "@/lib/access";
import { requireAccess } from "@/lib/auth";
import { listExceptions } from "@/lib/field/exceptions";
import { companyToday } from "@/lib/people/access";
import ExceptionRows from "@/components/ExceptionRows";
import { Card, Empty, PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Exceptions" };

/** What HR is asked to let go for one person, and what was answered (field-hiring FR-A11). */
export default async function Exceptions() {
  const u = await requireAccess("FIELD", "SEE", ...MANDATE_ROLES), today = await companyToday(), rows = await listExceptions(u, today), hr = isHiringAdmin(u);
  if (!rows) redirect("/console/mandates");
  const waiting = rows.filter((r) => r.state === "ASKED"), answered = rows.filter((r) => r.state !== "ASKED");
  return (
    <>
      <PageHeader kicker={<Link href="/console/mandates" className="hover:underline">Mandates</Link>} title="Exceptions" subtitle="One rule, for one person, until a day you choose. The day after, the rule applies again." />
      {waiting.length === 0 ? <Empty title={hr ? "Nothing to answer" : "Nothing waits for HR"} body={hr ? "It shows here as soon as someone asks." : "Ask on a person’s page. It shows here until HR answers."} /> : <Card title={`${waiting.length} ${hr ? "to answer" : "waiting for HR"}`} pad={false}><ExceptionRows rows={waiting} reader={u.id} hr={hr} today={today} named /></Card>}
      {answered.length > 0 && <Card title="Answered" className="mt-6" pad={false}><ExceptionRows rows={answered} reader={u.id} hr={hr} today={today} named /></Card>}
    </>
  );
}
