import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { HIRING_ROLES } from "@/lib/access";
import { requireAccess } from "@/lib/auth";
import { reachesOpening } from "@/lib/openings/reach";
import { companyId, prisma } from "@/lib/db";
import { standing, type Standing } from "@/lib/openings/closing";
import { filled, onPlan, openingFor } from "@/lib/openings/openings";
import { yours } from "@/lib/openings/referrals";
import { getBaseUrl } from "@/lib/settings";
import { answerEveryone, moveOpening } from "../../../opening-actions";
import Closing from "@/components/Closing";
import CopyLink from "@/components/CopyLink";
import { ActionForm, Submit } from "@/components/forms";
import { Badge, Card, fmtDate, PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Close this job" };

/** For a job on the hiring plan: who joined, who is still in the rounds, who wasn't decided on (hiring-plan FR-A6). */
export default async function CloseJob({ params }: { params: { id: string } }) {
  const u = await requireAccess("OPENINGS", "MANAGE", ...HIRING_ROLES);
  const o = await openingFor(params.id);
  if (!o || !(await reachesOpening(u, o.id))) notFound();
  const here = `/console/openings/${o.id}`;
  if (!onPlan(o) || (o.state !== "OPEN" && o.state !== "PAUSED")) redirect(here);
  const [x, base, company] = await Promise.all([standing(o.id), getBaseUrl(), prisma.company.findUniqueOrThrow({ where: { id: companyId() }, select: { name: true } })]);
  const mine = new Set((await yours(u.id, { applications: x.undecided.map((a) => a.id) })).map((a) => a.id));
  const names = (rows: Standing[], none: string) => rows.length === 0 ? <p className="text-sm text-ink-500">{none}</p> : (
    <ul className="space-y-2 text-sm">{rows.map((a) => <li key={a.id}><Link href={`${here}/${a.id}`} className="break-words font-semibold hover:underline">{a.name}</Link></li>)}</ul>
  );
  const people = `${x.left} ${x.left === 1 ? "person needs" : "people need"} an answer`;
  return (
    <>
      <PageHeader kicker={<Link href={here} className="hover:underline">{o.drive.title}</Link>} title="Close this job" subtitle={`${x.joined.length} of ${o.places} ${o.places === 1 ? "place" : "places"} filled. ${x.left ? `${people} before you can close it.` : "Everyone has an answer."}`} />
      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-6">
          <Card title="Still need an answer">
            {x.left === 0 ? <p className="text-sm text-ink-500">Nobody. You can close the job.</p> : (
              <>
                {x.left > x.undecided.length && <p className="mb-4 text-sm text-ink-700">The {x.undecided.length} who have waited longest, of {x.left}. The next ones follow.</p>}
                <Closing openingId={o.id} rows={x.undecided.map((a) => ({ ...a, mine: mine.has(a.id) }))} />
                {filled(o) && x.left > x.undecided.length && (
                  <ActionForm action={answerEveryone} className="mt-5 border-t border-ink-100 pt-5">
                    <input type="hidden" name="id" value={o.id} />
                    <Submit className="btn-outline btn-sm" pending="Telling them…" confirm="Keep everyone for another job? They see “Not going ahead”, and are asked if you may keep their details.">Keep everyone for another job</Submit>
                    <p className="mt-2 text-xs text-ink-500">Except those who are selected. Decide on each of them yourself.</p>
                  </ActionForm>
                )}
              </>
            )}
          </Card>
          <Card title="Close">
            <p className="text-sm text-ink-700">Nobody else can apply. Applications that lead nowhere are deleted 12 months from today.</p>
            <ActionForm action={moveOpening} className="mt-4 [&>div:last-child:empty]:hidden">
              <input type="hidden" name="id" value={o.id} /><input type="hidden" name="to" value="CLOSED" />
              <Submit disabled={x.left > 0} pending="Closing…">Close this job</Submit>
            </ActionForm>
            {x.left > 0 && <p className="mt-3 text-sm text-ink-500">{people} first.</p>}
          </Card>
        </div>
        <div className="min-w-0 space-y-6">
          <Card title="Joined">{names(x.joined, "Nobody yet.")}</Card>
          {x.offered.length > 0 && <Card title="With an offer">{names(x.offered, "")}<p className="mt-3 text-xs text-ink-500">Closing the job doesn’t end these.</p></Card>}
          {x.kept.length > 0 && (
            <Card title="Kept for another job">
              <ul className="space-y-3 text-sm">
                {x.kept.map((a) => <li key={a.id} className="flex items-start justify-between gap-3"><Link href={`${here}/${a.id}`} className="min-w-0 break-words font-semibold hover:underline">{a.name}</Link>{a.yes ? <Badge tone="green">Yes, {fmtDate(a.yes, false)}</Badge> : <Badge>No answer yet</Badge>}</li>)}
              </ul>
              <div className="mt-4 border-t border-ink-100 pt-4">
                <p className="mb-3 text-sm text-ink-500">Axiom doesn’t write to them. Send them this, so they know to answer.</p>
                <CopyLink label="Copy the message" copied="Message copied" url={`Hello, thank you for your interest in ${o.drive.title} at ${company.name}. We’re not going ahead this time, but we’d like to keep your details for another job, if you agree. Please answer on the page for your application, or sign in at ${base}/login.`} />
              </div>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
