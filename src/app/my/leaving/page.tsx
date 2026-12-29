import { myExit } from "@/lib/exit/exits";
import { lettersOf } from "@/lib/exit/letters";
import { REASONS } from "@/lib/exit/words";
import { showDays } from "@/lib/leave/show";
import { addDays, showDay } from "@/lib/people/fields";
import { requireEmployee } from "@/lib/people/guard";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import { Badge, Card, Empty, Facts, Field, PageHeader } from "@/components/ui";
import { sendResignation, withdrawResignation } from "../exit-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Leaving" };

/** Someone's own leaving: to ask, to follow it, and to take their letters. */
export default async function Leaving() {
  const { viewer, id } = await requireEmployee();
  const e = await myExit(viewer);
  if (!e) {
    return (
      <>
        <PageHeader title="Leaving" subtitle="Resign here. Your manager and HR see it at once, and nobody else does." />
        {!viewer.employed ? <Empty title="Not yet" body="You can resign once you work here." /> : (
          <Card className="max-w-2xl">
            <ActionForm action={sendResignation} className="space-y-4">
              <Field label="The last day you would like" hint="HR confirms the day, by your notice."><input name="lastDay" type="date" className="input max-w-xs" min={viewer.today} max={addDays(viewer.today, 366)} required /></Field>
              <Field label="Why you are leaving"><select name="reason" className="input" defaultValue="" required><option value="">Choose</option>{Object.entries(REASONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
              <Field label="Anything to add (optional)"><textarea name="note" className="input" rows={4} maxLength={1000} /></Field>
              <Field label="Your Axiom password"><input name="password" type="password" className="input max-w-md" maxLength={200} autoComplete="current-password" required /></Field>
              <p className="text-sm text-ink-500">You can withdraw this until HR confirms your last day.</p>
              <Submit pending="Sending…" confirm="Send your resignation to your manager and HR?">Resign</Submit>
            </ActionForm>
          </Card>
        )}
      </>
    );
  }
  const asked = e.state === "ASKED", letters = asked ? [] : await lettersOf(id, true, e.id);
  return (
    <>
      <PageHeader title="Leaving" subtitle={asked ? "HR has your resignation and confirms your last day." : e.lastDay && `Your last day is ${showDay(e.lastDay)}.`} />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card title={asked ? "Your resignation" : "Your last day"} action={asked && <Badge tone="amber">Waiting for HR</Badge>}>
          <Facts rows={[
            ...(e.lastDay ? [["Last day", showDay(e.lastDay)] as [string, string]] : []), ...(e.noticeFrom && !asked ? [["Notice from", showDay(e.noticeFrom)] as [string, string]] : []),
            ...(e.askedLastDay ? [["You asked for", showDay(e.askedLastDay)] as [string, string]] : []), ...(e.reason ? [["Why", REASONS[e.reason]] as [string, string]] : []), ...(e.note ? [["Your note", e.note] as [string, string]] : []),
          ]} />
          {asked && e.resigned
            ? <div className="mt-5"><ActionButton action={withdrawResignation.bind(null, e.id)} confirm="Withdraw your resignation?" className="btn-outline">Withdraw</ActionButton></div>
            : <p className="mt-5 text-sm text-ink-500">You can sign in until the end of your last day. To change anything, talk to HR.</p>}
        </Card>
        {!asked && (
          <div className="space-y-6">
            <Card title="Final wages and leave">
              <Facts rows={[["Final wages due", e.wagesDue && showDay(e.wagesDue)], ...e.leave.map((l): [string, string] => [`${l.name} left`, l.left < 0 ? `${showDays(-l.left)} taken in advance` : showDays(l.left)])]} />
              <p className="mt-4 text-sm text-ink-500">Leave is counted to your last day.</p>
            </Card>
            {e.items.length > 0 && (
              <Card title="What to give back">
                <ul className="space-y-3 text-sm">{e.items.map((l) => <li key={l.deskId} className="break-words"><p className={l.left.length ? "font-medium text-ink-900" : "text-ink-500 line-through"}>{l.name}</p>{l.left.length > 0 && <p className="text-ink-500">{l.left.map((h) => `${h.kind} ${h.tag}`).join(", ")}</p>}</li>)}</ul>
                <p className="mt-4 text-sm text-ink-500">By your last day.</p>
              </Card>
            )}
            <Card title="Letters">
              {letters.length === 0 ? <p className="text-sm text-ink-500">HR puts your relieving and experience letters here. Download them before your last day ends, or ask HR to send them.</p>
                : <><ul className="space-y-2 text-sm">{letters.map((l) => <li key={l.id}><a href={`/api/employee-files/${l.id}`} className="break-words font-semibold text-brand-700 hover:underline">{l.name}</a></li>)}</ul><p className="mt-4 text-sm text-ink-500">Download them before your last day ends.</p></>}
            </Card>
          </div>
        )}
      </div>
    </>
  );
}
