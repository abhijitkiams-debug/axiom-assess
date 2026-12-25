import Link from "next/link";
import { prisma } from "@/lib/db";
import { peopleWhere, type Person } from "@/lib/people/access";
import { requirePeople } from "@/lib/people/guard";
import { signInsOf, type SignIn } from "@/lib/people/signins";
import GiveSignIns from "@/components/GiveSignIns";
import { Card, PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign-ins" };

const AT_ONCE = 100;
/** What stands in the way, and what HR can do about it on the record. */
const WAITING: [SignIn["state"], string, string][] = [
  ["account", "Already has an account", "Their work email belongs to a staff or candidate account. Open the record to link it."],
  ["noEmail", "No work email", "People sign in with their work email. Add it to the record first."],
  ["taken", "Email used by someone else", "Another employee signs in with this email. Correct one of the two records."],
];

export default async function SignIns() {
  const { viewer } = await requirePeople();
  const people = await prisma.$queryRaw<Person[]>`SELECT t.* FROM employees_as_of(${viewer.today}::date) t WHERE t."status" <> 'left' AND NOT t."id" = ANY(${viewer.selves}) AND ${peopleWhere(viewer, "full")} ORDER BY t."name", t."id"`;
  const states = await signInsOf(people);
  const of = (...s: SignIn["state"][]) => people.filter((p) => s.includes(states.get(p.id)!.state));
  const ready = of("none");
  const have = of("on", "own").length;
  return (
    <>
      <PageHeader
        title="Sign-ins"
        subtitle={`${have.toLocaleString("en-IN")} of ${people.length.toLocaleString("en-IN")} can sign in to see their own record. Nothing is emailed: you hand out the passwords.`}
        actions={<Link href="/console/employees" className="btn-outline">Employees</Link>}
      />
      <Card title={`Ready for a sign-in: ${ready.length.toLocaleString("en-IN")}`}>
        {ready.length > AT_ONCE && <p className="mb-3 text-sm text-ink-500">The first {AT_ONCE} are below. The next ones appear when these are done.</p>}
        <GiveSignIns people={ready.slice(0, AT_ONCE).map((p) => ({ id: p.id, name: p.name, number: p.number, email: p.workEmail! }))} />
      </Card>
      {WAITING.map(([state, title, what]) => {
        const list = of(state);
        return list.length > 0 && (
          <Card key={state} title={`${title}: ${list.length.toLocaleString("en-IN")}`} className="mt-6" pad={false}>
            <p className="px-5 pt-4 text-sm text-ink-500">{what}</p>
            <ul className="grid gap-x-6 px-5 py-3 sm:grid-cols-2">
              {list.map((p) => <li key={p.id} className="py-1.5 text-sm"><Link href={`/console/employees/${p.id}`} className="break-words font-semibold hover:underline">{p.name}</Link> <span className="text-ink-500">{p.number}</span></li>)}
            </ul>
          </Card>
        );
      })}
    </>
  );
}
