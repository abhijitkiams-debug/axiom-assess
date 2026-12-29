import { teamExits } from "@/lib/exit/exits";
import { viewsWanted } from "@/lib/exit/probation";
import { EXIT_STATES, REASONS, VIEWS } from "@/lib/exit/words";
import { waitingFor } from "@/lib/leave/requests";
import { showDay } from "@/lib/people/fields";
import { requireEmployee } from "@/lib/people/guard";
import { fixesFor } from "@/lib/attendance/fixes";
import { swapsFor } from "@/lib/attendance/rosters";
import FixApprovals, { SwapApprovals } from "@/components/FixApprovals";
import { ActionForm, Submit } from "@/components/forms";
import LeaveApprovals from "@/components/LeaveApprovals";
import { Badge, Card, Field, PageHeader } from "@/components/ui";
import { sendView } from "../exit-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Approvals" };

export default async function Approvals({ searchParams: s }: { searchParams: { saved?: string } }) {
  const { viewer } = await requireEmployee();
  const [leave, views, exits, fixes, swaps] = await Promise.all([waitingFor(viewer), viewsWanted(viewer), teamExits(viewer), fixesFor(viewer), swapsFor(viewer)]);
  return (
    <>
      <PageHeader title="Approvals" subtitle="What waits for your answer, and who in your team is leaving." />
      {s.saved && <p role="status" className="mb-6 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Sent to HR.</p>}
      <div className="space-y-6">
        {views.length > 0 && (
          <Card title="Probation" pad={false}>
            <p className="px-5 pt-4 text-sm text-ink-500">Tell HR what you suggest. HR decides.</p>
            <ul className="mt-2 divide-y divide-ink-100">
              {views.map((p) => (
                <li key={p.id} className="px-5 py-4 text-sm">
                  <p className="mb-3 break-words"><span className="font-semibold">{p.name}</span> <span className="text-ink-500">{p.number}</span>. Probation {p.endsOn < viewer.today ? "ended" : "ends"} {showDay(p.endsOn)}.</p>
                  <ActionForm action={sendView}>
                    <input type="hidden" name="id" value={p.id} />
                    <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
                      <Field label="You suggest"><select name="view" className="input" defaultValue="" required><option value="">Choose</option>{Object.entries(VIEWS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
                      <Field label="Note" hint="HR reads this. Needed unless you suggest to confirm."><textarea name="note" className="input" rows={2} maxLength={500} /></Field>
                    </div>
                    <div className="mt-3"><Submit className="btn-primary btn-sm">Send to HR<span className="sr-only"> about {p.name}</span></Submit></div>
                  </ActionForm>
                </li>
              ))}
            </ul>
          </Card>
        )}
        {exits.length > 0 && (
          <Card title="Leaving your team" pad={false}>
            <ul className="divide-y divide-ink-100">
              {exits.map((e) => (
                <li key={e.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-4 text-sm">
                  <div className="min-w-0 flex-1 basis-56 space-y-1">
                    <p className="break-words"><span className="font-semibold">{e.name}</span>. {e.lastDay ? `Last day ${showDay(e.lastDay)}.` : e.askedLastDay && `Asked for ${showDay(e.askedLastDay)} as the last day.`}</p>
                    {e.reason && <p className="text-ink-700">{REASONS[e.reason]}</p>}
                    {e.note && <p className="whitespace-pre-line break-words text-ink-700">“{e.note}”</p>}
                  </div>
                  <Badge tone={e.lastDay ? "brand" : "amber"}>{EXIT_STATES[e.state]}</Badge>
                </li>
              ))}
            </ul>
            {exits.some((e) => !e.lastDay) && <p className="border-t border-ink-100 px-5 py-3 text-sm text-ink-500">HR confirms the last day. Until then, keep a resignation between you, them and HR.</p>}
          </Card>
        )}
        <SwapApprovals rows={swaps} />
        <FixApprovals rows={fixes} />
        {(leave.length > 0 || views.length + exits.length + fixes.length + swaps.length === 0) && <LeaveApprovals rows={leave} />}
      </div>
    </>
  );
}
