import Link from "@/components/Link";
import { Part } from "@/components/ReadOnly";
import { notFound } from "next/navigation";
import { tickLeavingTask } from "@/app/my/exit-actions";
import { manages, sees } from "@/lib/access";
import { accessOf } from "@/lib/exit/access";
import { exitFor, type ExitDetail } from "@/lib/exit/exits";
import { lettersOf } from "@/lib/exit/letters";
import { EXIT_KINDS, KIND_ABOUT, REASONS, type ExitKind } from "@/lib/exit/words";
import { showDays } from "@/lib/leave/show";
import { panelModule } from "@/lib/modules";
import { showDay } from "@/lib/people/fields";
import { requirePeople } from "@/lib/people/guard";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import { Badge, Card, cx, Facts, fmtDate, PageHeader } from "@/components/ui";
import { closeSignIn, removeLetter } from "../../exit-actions";
import { ExitState } from "../ExitState";
import Panel, { isPanel } from "./Panel";

export const dynamic = "force-dynamic";

const LINK = "font-semibold text-brand-700 hover:underline";
const LATER = ["task", "letter", "release"];

/** Everything about one person leaving, for HR. A closed one shows what happened and nothing to press. */
export default async function ExitPage({ params, searchParams: s }: { params: { id: string }; searchParams: { do?: string; task?: string; saved?: string } }) {
  const { viewer, admin, user } = await requirePeople("EXITS", "SEE");
  const e = await exitFor(viewer, params.id);
  if (!e) notFound();
  // Once they work here again, only the checklist and the letters go on.
  const open = (e.state === "ASKED" || e.state === "CONFIRMED") && !e.rehired, confirmed = e.state === "CONFIRMED";
  const decides = user.role !== "STAFF" || e.kind !== "RESIGNED"; // an approval, as in exit-actions.ts
  const panel = isPanel(s.do) && manages(user, panelModule("exits", s.do)) && (decides || LATER.includes(s.do)) ? s.do : null;
  const [letters, access] = await Promise.all([sees(user, "LETTERS") ? lettersOf(e.employeeId, false, e.id) : [], accessOf(e.person)]);
  const base = `/console/exits/${e.id}`;
  const go = (to: string, label: string, className = "btn-outline btn-sm") => <Link href={`${base}?do=${to}`} scroll={false} className={className}>{label}</Link>;
  const waiting = letters.filter((l) => !l.releasedAt).length;
  const moved = e.history.filter((h) => h.did === "confirmed" || h.did === "dates changed").at(-1)?.at;
  const late = confirmed ? e.tasks.filter((t) => !t.done && t.due && t.due < viewer.today).length + (e.lastDay! < viewer.today ? e.items.filter((l) => l.left.length).length : 0) : 0;
  return (
    <>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-3 break-words">{e.person.name}<ExitState state={e.state} passed={e.passed} /></span>}
        subtitle={[e.person.number, EXIT_KINDS[e.kind], confirmed && e.lastDay && `last day ${showDay(e.lastDay)}`].filter(Boolean).join(" · ")}
        actions={<><Link href="/console/exits" className="btn-ghost">Exits</Link><Link href={`/console/employees/${e.employeeId}`} className="btn-outline">Record</Link>{e.state === "ASKED" && decides && <Link href={`${base}?do=confirm`} scroll={false} className="btn-primary">Confirm last day</Link>}</>}
      />
      {s.saved && !s.do && <p role="status" className="mb-6 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Saved.</p>}
      {e.rehired && <p className="mb-6 text-sm text-ink-700">They work here again. This is how they left last time.</p>}
      {panel && (open || (confirmed && LATER.includes(panel))) && <Part edits><Panel key={`${panel} ${s.task ?? ""}`} panel={panel} e={e} base={base} viewer={viewer} task={s.task} letters={waiting} /></Part>}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <Card title="Leaving">
            {e.state === "ASKED" && <p className="mb-5 text-sm text-ink-700">{KIND_ABOUT[e.kind]}</p>}
            <Facts rows={[
              ["How they leave", EXIT_KINDS[e.kind]],
              ...rows([["They asked for", e.askedLastDay && showDay(e.askedLastDay)], ["Their reason", e.reason && REASONS[e.reason]], ["Note", e.note && <span className="whitespace-pre-line">{e.note}</span>]]),
              ...(confirmed ? rows([["Notice from", e.noticeFrom && showDay(e.noticeFrom)], ["Last day", e.lastDay && showDay(e.lastDay)], ["Why this day", e.why]]) : []),
              ...(e.proposal ? [["Notice gives", `${showDay(e.proposal.lastDay)}: ${e.proposal.noticeDays} days from ${showDay(e.proposal.noticeFrom)}${e.proposal.probation ? ", as they are on probation" : ""}`] as [string, string]] : []),
              ...rows([["Why cancelled", e.endReason], ["Manager", e.managerName]]),
            ]} />
            {open && !decides && <p className="mt-5 text-sm text-ink-500">HR or a Company Admin decides about a resignation.</p>}
            {open && decides && <div className="mt-5 flex flex-wrap gap-2">{go("confirm", confirmed ? "Change dates" : "Confirm last day")}{go("kind", "Change how they leave")}{!e.passed && go("cancel", "Cancel exit")}</div>}
          </Card>
          {e.emergency && open && <Card title="Emergency contact"><Facts rows={[["Name", e.emergency.name], ["Phone", e.emergency.phone]]} /></Card>}
          {confirmed && (
            <Card title="Final wages and leave">
              <Facts rows={[["Final wages due", e.wagesDue && showDay(e.wagesDue)], ...e.leave.map((l): [string, string] => [`${l.name} left`, l.left < 0 ? `${showDays(-l.left)} taken in advance` : showDays(l.left)])]} />
              <p className="mt-4 text-sm text-ink-500">Leave is counted to the last day. Tasks that are still open, or things not returned, don’t move the wages date.</p>
            </Card>
          )}
          {open && <Ties e={e} />}
        </div>
        <div className="space-y-6">
          {confirmed && (
            <Card title={late ? `Checklist, ${late} late` : "Checklist"} action={go("task", "Add task")} pad={false}>
              {e.tasks.length + e.items.length === 0 ? <p className="p-5 text-sm text-ink-500">No tasks.</p> : (
                <ul className="divide-y divide-ink-100">
                  {e.items.map((l) => (
                    <li key={l.deskId} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3 text-sm">
                      <div className="min-w-0 flex-1 basis-48">
                        <p className={cx("break-words font-medium", l.left.length ? "text-ink-900" : "text-ink-500 line-through")}>{l.name}</p>
                        <p className="break-words text-ink-500">{l.left.length ? <>{l.left.map((h) => `${h.kind} ${h.tag}`).join(", ")} · by {showDay(e.lastDay)}{l.lettersWait && " · letters wait for this"}</> : "All settled"}</p>
                      </div>
                      {l.left.length > 0 && e.lastDay! < viewer.today && <Badge tone="red">Late</Badge>}
                    </li>
                  ))}
                  {e.tasks.map((t) => (
                    <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3 text-sm">
                      <div className="min-w-0 flex-1 basis-48">
                        <p className={cx("break-words font-medium", t.done ? "text-ink-500 line-through" : "text-ink-900")}>{t.name}</p>
                        <p className="break-words text-ink-500">{t.ownerName}{t.due && ` · by ${showDay(t.due)}`}{t.needed && " · letters wait for this"}</p>
                      </div>
                      {!t.done && t.due && t.due < viewer.today && <Badge tone="red">Late</Badge>}
                      <ActionButton action={tickLeavingTask.bind(null, t.id, !t.done)}>{t.done ? "Not done" : "Done"}<span className="sr-only"> {t.name}</span></ActionButton>
                      <Link href={`${base}?do=task&task=${t.id}`} scroll={false} className="btn-ghost btn-sm">Edit<span className="sr-only"> {t.name}</span></Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
          {open && (
            <Card title="Sign-in">
              <p className="break-words text-sm text-ink-700">{!access.own ? "They have no sign-in linked to their record." : access.own.active ? `${access.own.email} ${e.passed ? "stopped working at the end of their last day." : confirmed ? "works until the end of their last day." : "works."}` : `${access.own.email} is closed.`}{e.accessClosedAt && ` Closed by HR on ${fmtDate(e.accessClosedAt)}.`}</p>
              {/* One form in every state, so what it says stays on screen once the button is gone. */}
              <ActionForm action={closeSignIn} className="mt-4"><input type="hidden" name="id" value={e.id} />{access.own?.active && <Submit className="btn-outline" pending="Closing…" confirm={`Close ${access.own.email} now? They are signed out at their next click, before their last day.`}>Close now</Submit>}</ActionForm>
              {access.other.map((o) => (
                <ActionForm key={o.id} action={closeSignIn} className="border-t border-ink-100 pt-4">
                  <input type="hidden" name="id" value={e.id} /><input type="hidden" name="userId" value={o.id} />
                  <p className="mb-3 break-words text-sm text-ink-900">Another account uses {o.email} and isn’t linked to this record, so it stays open after their last day.</p>
                  {admin ? <Submit className="btn-outline" pending="Closing…" confirm={`Close ${o.email}? Do this only if the account is theirs.`}>Close that account</Submit> : <p className="text-sm text-ink-700">If it is theirs, ask a Company Admin to close it here.</p>}
                </ActionForm>
              ))}
            </Card>
          )}
          {confirmed && sees(user, "LETTERS") && (
            <Part edits={manages(user, "LETTERS")}><Card title="Letters" action={go("letter", "Make a letter")}>
              {letters.length === 0 ? <p className="text-sm text-ink-500">None yet. Make the relieving and experience letter from a template, or upload one.</p> : (
                <ul className="space-y-3">
                  {letters.map((l) => (
                    <li key={l.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
                      <a href={`/api/employee-files/${l.id}`} className={cx("min-w-0 [overflow-wrap:anywhere]", LINK)}>{l.name}</a>
                      <Badge tone={l.releasedAt ? "green" : "gray"}>{l.releasedAt ? "Released" : "Only HR sees it"}</Badge>
                      {!l.releasedAt && moved && l.createdAt < moved && <Badge tone="amber">Made before the last day changed</Badge>}
                      {!l.releasedAt && <ActionButton action={removeLetter.bind(null, l.id)} confirm={`Remove ${l.name}?`} className="btn-ghost btn-sm">Remove<span className="sr-only"> {l.name}</span></ActionButton>}
                    </li>
                  ))}
                </ul>
              )}
              {waiting > 0 && <div className="mt-5">{go("release", waiting === 1 ? "Release the letter" : `Release ${waiting} letters`)}</div>}
              {e.releaseWhy && <p className="mt-4 break-words text-sm text-ink-700">Released before the checklist was done: {e.releaseWhy}</p>}
              <p className="mt-4 text-sm text-ink-500">Once released, they can download it for as long as they can sign in. After that, send it to them yourself.</p>
            </Card></Part>
          )}
        </div>
      </div>
      <Card title="History" className="mt-6">
        <ol className="space-y-4">
          {e.history.map((h, i) => <li key={i} className="text-sm"><p className="break-words text-ink-900">{saidStep(h)}</p>{h.why && <p className="break-words text-ink-700">“{h.why}”</p>}<p className="mt-0.5 text-xs text-ink-500">{h.by ?? "Someone who is gone"} · {fmtDate(h.at)}</p></li>)}
        </ol>
      </Card>
    </>
  );
}

const rows = (all: [string, React.ReactNode][]) => all.filter(([, v]) => v);

/** What still hangs on them. Nothing moves to someone else by itself. */
function Ties({ e }: { e: ExitDetail }) {
  const t = e.ties;
  const none = !t.reports.length && !t.interviews.length && !t.offers.length && !t.tasks && !t.leave.length && !t.lastAdmin;
  return (
    <Card title="Still with them">
      {none ? <p className="text-sm text-ink-500">Nothing. Nobody reports to them, and no interview, offer or leave is ahead.</p> : (
        <ul className="space-y-3 text-sm text-ink-900 [&>li]:break-words">
          {t.lastAdmin && <li>They are the only Company Admin. Make someone else one first, under Users.</li>}
          {t.reports.length > 0 && <li>{t.reports.length === 1 ? "1 person reports" : `${t.reports.length} people report`} to them: {t.reports.slice(0, 5).map((r) => r.name).join(", ")}{t.reports.length > 5 && ` and ${t.reports.length - 5} more`}. <Link href={`/console/employees/${e.employeeId}?do=team`} className={LINK}>Give them a new manager</Link></li>}
          {t.interviews.map((i) => <li key={i.id}>Interviews {i.name} on {fmtDate(i.at)}. Book it with someone else.</li>)}
          {t.offers.map((o) => <li key={o.id}>Named in the offer for <Link href={`/console/offers/${o.id}`} className={LINK}>{o.name}</Link>, as its manager or as who prepared it.</li>)}
          {t.tasks > 0 && <li>{t.tasks === 1 ? "1 open task" : `${t.tasks} open tasks`} for people who join or leave.</li>}
          {t.leave.map((l) => <li key={l.id}>Leave from {showDay(l.fromDay)} to {showDay(l.toDay)} goes past their last day. <Link href={`/console/leave/${e.employeeId}`} className={LINK}>Open leave</Link></li>)}
        </ul>
      )}
    </Card>
  );
}

const kind = (k?: string) => EXIT_KINDS[k as ExitKind] ?? "";
function saidStep(h: ExitDetail["history"][number]): string {
  switch (h.did) {
    case "asked": return `Asked to leave, with ${showDay(h.lastDay ?? null)} as the last day`;
    case "opened": return `Exit started: ${kind(h.kind)}`;
    case "confirmed": return `Last day confirmed: ${showDay(h.to ?? null)}`;
    case "dates changed": return h.from === h.to ? `Dates changed. The last day stays ${showDay(h.to ?? null)}` : `Last day moved from ${showDay(h.from ?? null)} to ${showDay(h.to ?? null)}`;
    case "kind changed": return `Changed from ${kind(h.from)} to ${kind(h.to)}`;
    case "withdrawn": return "Resignation withdrawn";
    case "cancelled": return "Exit cancelled";
    case "access closed": return `Sign-in closed: ${h.email}`;
    case "letters released": return "Letters released";
    default: return [h.did[0].toUpperCase() + h.did.slice(1), h.task ?? h.file].filter(Boolean).join(": ");
  }
}
