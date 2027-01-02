import Link from "next/link";
import { redirect } from "next/navigation";
import { isHiringAdmin, MANDATE_ROLES } from "@/lib/access";
import { requireAccess } from "@/lib/auth";
import { expiring, noNewCases, toCheck, verificationsDue, type Person } from "@/lib/field/due";
import { codeOf } from "@/lib/field/mandates";
import { paperSetup } from "@/lib/field/paper-list";
import { checksPapers } from "@/lib/field/papers";
import { reachOf } from "@/lib/field/reach";
import { companyToday } from "@/lib/people/access";
import { showDay, type Day } from "@/lib/people/fields";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Papers" };

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/** What of the papers waits for HR, is owed, or runs out (field-hiring FR-B4, FR-B5). A recruiter sees their own people. */
export default async function PapersDue() {
  const u = await requireAccess("FIELD", "SEE", ...MANDATE_ROLES), reach = reachOf(u), hr = isHiringAdmin(u), checks = checksPapers(u);
  if (!reach || !(await paperSetup()).on) redirect("/console/mandates");
  const today = await companyToday();
  const [check, owed, ending] = await Promise.all([checks ? toCheck(reach, today) : [], verificationsDue(reach, today), expiring(reach, today)]), stopped = await noNewCases(ending.map((x) => x.id), today);
  return (
    <>
      <PageHeader kicker={<Link href="/console/mandates" className="hover:underline">Mandates</Link>} title="Papers" subtitle={checks ? "What to check, what is still owed, and what runs out." : "What your people still owe, and what runs out."} actions={hr && <Link href="/console/packs" className="btn-outline">Audit packs</Link>} />
      {check.length + owed.length + ending.length === 0 ? <Empty title="Nothing is waiting" body={checks ? "A paper shows here as soon as someone sends one." : "A verification that is owed and a paper that runs out show here."} /> : (
        <div className="space-y-6">
          {check.length > 0 && <List title={`To check (${check.length})`} rows={check.map((x) => ({ x, key: x.id, what: [x.papers > 0 && `${x.papers} ${x.papers === 1 ? "paper" : "papers"}`, x.samePan && "PAN known for someone else"].filter(Boolean).join(", "), word: "Since", on: x.since }))} />}
          {owed.length > 0 && <List title={`Police verification owed (${owed.length})`} rows={owed.map((x) => ({ x, key: x.id, word: "Due", on: x.dueOn, red: x.left < 0 ? `${days(-x.left)} late` : undefined, soon: x.left === 0 ? "Today" : `${days(x.left)} left` }))} />}
          {ending.length > 0 && <List title={`Expired, or within 30 days (${ending.length})`} rows={ending.map((x) => ({ x, key: `${x.id} ${x.askId}`, what: x.paper, word: x.left < 0 ? "Expired" : "Expires", on: x.expiresOn, red: x.left >= 0 ? undefined : x.askId === "police" && stopped.has(x.id) ? "No new cases" : "Expired", soon: x.near ? (x.left === 0 ? "Today" : `${days(x.left)} left`) : undefined }))} />}
        </div>
      )}
    </>
  );
}

type Item = { x: Person; key: string; what?: string; word: string; on: Day; red?: string; soon?: string };
const List = ({ title, rows }: { title: string; rows: Item[] }) => (
  <Card title={title} pad={false}>
    <ul className="divide-y divide-ink-100">
      {rows.map(({ x, key, what, word, on, red, soon }) => (
        <li key={key} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 py-3 text-sm">
          <span className="min-w-0 break-words"><Link href={`/console/mandates/${x.mandateId}/${x.id}`} className="font-semibold text-ink-900 hover:underline">{x.name}</Link> <span className="text-ink-500">{[codeOf(x.number), what].filter(Boolean).join(", ")}</span></span>
          <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-ink-600"><span>{word} {showDay(on)}</span>{red ? <Badge tone="red">{red}</Badge> : soon && <Badge tone="amber">{soon}</Badge>}</span>
        </li>
      ))}
    </ul>
  </Card>
);
