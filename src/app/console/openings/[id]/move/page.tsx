import Link from "next/link";
import { notFound } from "next/navigation";
import { HIRING_ROLES } from "@/lib/access";
import { requireAccess } from "@/lib/auth";
import { reachesOpening } from "@/lib/openings/reach";
import { prisma } from "@/lib/db";
import { AT_ONCE } from "@/lib/openings/applicants";
import { entry, matchAccounts } from "@/lib/openings/deciding";
import { openingFor } from "@/lib/openings/openings";
import { MoveIn } from "@/components/Applicants";
import { Card, Empty, fmtDate, PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Move to round 1" };

const STUCK = {
  "no-email": "No email. Add one on their page first.",
  "same-person": "Applied more than once. On their page, say which application to keep.",
  staff: "That email belongs to",
};

/** Whose accounts these are, before anything happens (openings, DESIGN section 5). */
export default async function Move({ params, searchParams }: { params: { id: string }; searchParams: { a?: string | string[] } }) {
  const u = await requireAccess("OPENINGS", "MANAGE", ...HIRING_ROLES);
  const o = await openingFor(params.id);
  if (!o || !(await reachesOpening(u, o.id))) notFound();
  const ids = [searchParams.a ?? []].flat().slice(0, AT_ONCE);
  const here = await prisma.application.findMany({ where: { id: { in: ids }, openingId: o.id }, select: { id: true } });
  const [first, found] = await Promise.all([entry(o.driveId), matchAccounts(here.map((a) => a.id))]);
  const stuck = found.flatMap((m) => (m.found === "new" || m.found === "candidate" ? [] : [{ ...m, why: m.found === "staff" ? `${STUCK.staff} ${m.who}. They need to apply with their own.` : STUCK[m.found] }]));
  const back = `/console/openings/${o.id}`;
  return (
    <>
      <PageHeader kicker={<Link href={back} className="hover:underline">{o.drive.title}</Link>} title="Move to round 1" subtitle="Each person gets a sign-in for the rounds. Nothing is emailed: you get one file with a message for each to send." />
      {o.state === "CLOSED" ? <Empty title="This job is closed" body="Open it again to move people." action={<Link href={back} className="btn-outline">Back to the job</Link>} />
        : "error" in first ? <Empty title="The rounds aren’t ready" body={first.error} action={<Link href={`/console/drives/${o.driveId}`} className="btn-primary">Set up rounds</Link>} />
        : (
          <div className="space-y-6">
            <Card title={`Into ${first.title}`}>
              <MoveIn openingId={o.id} ended={first.ended && `${first.title} closed on ${fmtDate(first.ended)}, so nobody could take it. Give it a later end first.`}
                people={found.flatMap((m) => ((m.found === "new" || m.found === "candidate") && m.email ? [{ id: m.id, name: m.name, email: m.email, account: m.accountId ? { id: m.accountId, who: m.who!, unproven: m.unproven } : null }] : []))} />
            </Card>
            {stuck.length > 0 && (
              <Card title="Can’t be moved yet">
                <ul className="divide-y divide-ink-100 text-sm">
                  {stuck.map((m) => <li key={m.id} className="py-3"><Link href={`${back}/${m.id}`} className="break-words font-semibold hover:underline">{m.name}</Link><p className="text-ink-500">{m.why}</p></li>)}
                </ul>
              </Card>
            )}
          </div>
        )}
    </>
  );
}
