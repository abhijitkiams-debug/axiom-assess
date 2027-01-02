import Link from "@/components/Link";
import { deskChoices } from "@/lib/desks/desks";
import type { ExitDetail } from "@/lib/exit/exits";
import { EXIT_KINDS } from "@/lib/exit/words";
import { listTemplates } from "@/lib/offers/templates";
import { managerChoices, type Viewer } from "@/lib/people/access";
import { showDay } from "@/lib/people/fields";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import { TaskFields } from "@/components/JoiningForms";
import LetterChoice from "@/components/LetterChoice";
import { OfferUpload } from "@/components/OfferForm";
import Opened from "@/components/Opened";
import { Card, Field } from "@/components/ui";
import { cancelLeaving, changeExitKind, confirmLastDay, dropExitTask, keepExitTask, releaseLeaving } from "../../exit-actions";

const PANELS = ["confirm", "kind", "cancel", "task", "letter", "release"] as const;
type PanelName = (typeof PANELS)[number];
export const isPanel = (x: unknown): x is PanelName => (PANELS as readonly unknown[]).includes(x);

/** One thing at a time, opened above the exit. */
export default async function Panel({ panel, e, base, viewer, task, letters }: { panel: PanelName; e: ExitDetail; base: string; viewer: Viewer; task?: string; letters: number }) {
  const name = e.person.name, confirmed = e.state === "CONFIRMED";
  const card = (title: string, body: React.ReactNode) => <Opened><Card title={title} action={<Link href={base} scroll={false} className="btn-ghost btn-sm">Cancel</Link>} className="mb-6">{body}</Card></Opened>;
  const id = <input type="hidden" name="id" value={e.id} />;
  const why = (label: string, optional = false) => <Field label={label}><textarea name="reason" className="input" rows={2} maxLength={500} required={!optional} /></Field>;

  if (panel === "confirm") {
    return card(confirmed ? "Change dates" : "Confirm last day", (
      <ActionForm action={confirmLastDay}>
        {id}<input type="hidden" name="version" value={e.version} />
        {e.ties.reports.length > 0 && <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-ink-900">People report to {name}. <Link href={`/console/employees/${e.employeeId}?do=team`} className="font-semibold underline">Give them a new manager</Link> from the day after the last day, first.</p>}
        {e.proposal && <p className="mb-4 text-sm text-ink-700">{e.proposal.noticeDays} days of notice from {showDay(e.proposal.noticeFrom)}{e.askedLastDay === e.proposal.lastDay ? ", and the later day they asked for, give" : " give"} {showDay(e.proposal.lastDay)}.{e.askedLastDay && e.askedLastDay !== e.proposal.lastDay && ` They asked for ${showDay(e.askedLastDay)}.`}</p>}
        {/* When someone else saved first, their dates replace the ones typed here, so a second press can't undo them. */}
        <div key={e.version} className="grid gap-4 sm:grid-cols-2">
          {e.kind !== "DIED" && <Field label={e.proposal ? "Notice from" : "Notice from (optional)"}><input name="noticeFrom" type="date" className="input" defaultValue={e.noticeFrom ?? e.proposal?.noticeFrom ?? ""} /></Field>}
          <Field label={e.kind === "DIED" ? "Date" : "Last day"}><input name="lastDay" type="date" className="input" defaultValue={e.lastDay ?? e.proposal?.lastDay ?? ""} required /></Field>
          <div className="sm:col-span-2"><Field label={confirmed ? "Why it changes" : e.proposal ? "Why, if you choose another day" : "Note (optional)"}><input name="why" className="input" maxLength={500} autoComplete="off" required={confirmed} /></Field></div>
        </div>
        <p className="mt-3 text-sm text-ink-500">{e.kind === "DIED" ? "Their record closes after this date." : "They work here up to and including the last day, and see it as soon as you save."} {!confirmed && "The checklist starts now."}</p>
        <div className="mt-4"><Submit>{confirmed ? "Save dates" : "Confirm"}</Submit></div>
      </ActionForm>
    ));
  }
  if (panel === "kind") {
    return card("Change how they leave", (
      <ActionForm action={changeExitKind}>
        {id}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="How they leave"><select name="kind" className="input" defaultValue="" required><option value="">Choose</option>{Object.entries(EXIT_KINDS).filter(([k]) => k !== e.kind).map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select></Field>
          {why("Why")}
        </div>
        <p className="mt-3 text-sm text-ink-500">Both stay in the history. {!confirmed && "They and their managers see a resignation as soon as you save. "}{confirmed && "The dates and the checklist stay as they are, so look through them after."}</p>
        <div className="mt-4"><Submit>Change</Submit></div>
      </ActionForm>
    ));
  }
  if (panel === "cancel") {
    return card("Cancel exit", (
      <ActionForm action={cancelLeaving}>
        {id}{why("Why")}
        <p className="mt-3 text-sm text-ink-500">{confirmed ? "The notice and last day are cleared, and the checklist ends." : e.lastDay ? `Their last day, ${showDay(e.lastDay)}, stays on the record. If they are staying, confirm the last day first, then cancel.` : "Nothing on their record changes."} The history stays.{e.accessClosedAt && " Their sign-in stays closed until you switch it on again, on their record."}</p>
        <div className="mt-4"><Submit className="btn-danger">Cancel this exit</Submit></div>
      </ActionForm>
    ));
  }
  if (!confirmed) return null;
  if (panel === "task") {
    const t = e.tasks.find((x) => x.id === task);
    return card(t ? "Edit task" : "Add a task", (
      <>
        <ActionForm action={keepExitTask}>
          {id}{t && <input type="hidden" name="task" value={t.id} />}
          <TaskFields around="last day" people={await managerChoices(viewer)} desks={await deskChoices()} value={t} person={t?.ownerId && t.ownerName} />
          <label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" name="needed" value="1" defaultChecked={t?.needed} className="h-4 w-4 accent-brand-600" /> Letters wait for this</label>
          <div className="mt-5"><Submit>{t ? "Save task" : "Add task"}</Submit></div>
        </ActionForm>
        {t && <ActionButton action={dropExitTask.bind(null, e.id, t.id)} confirm="Remove this task?" className="btn-ghost btn-sm mt-2">Remove task</ActionButton>}
      </>
    ));
  }
  if (panel === "letter") {
    return card("Make a letter", (
      <OfferUpload url="/api/employee-files" hidden={{ employeeId: e.employeeId, purpose: "LEAVING" }} button="Make letter" to={`${base}?saved=1`}>
        <LetterChoice templates={await listTemplates("LEAVING")} purpose="LEAVING" source="their record on the last day" />
        <p className="mt-3 text-sm text-ink-500">Only HR sees it until you release it. Read it first.</p>
      </OfferUpload>
    ));
  }
  return letters === 0 ? null : card(letters === 1 ? "Release the letter" : `Release ${letters} letters`, (
    <ActionForm action={releaseLeaving}>
      {id}
      {e.waitsFor.length > 0 && <><p className="mb-4 text-sm text-ink-900">Still open: {e.waitsFor.join(", ")}.</p>{why("Why the letters go out before that")}</>}
      <p className="mt-3 text-sm text-ink-500">{name} can download {letters === 1 ? "it" : "them"} from then on. This can’t be taken back.</p>
      <div className="mt-4"><Submit>Release</Submit></div>
    </ActionForm>
  ));
}
