import Link from "next/link";
import { tickJoiningTask } from "@/app/my/joining-actions";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import { JoinedForm, TaskFields } from "@/components/JoiningForms";
import LetterChoice from "@/components/LetterChoice";
import { OfferUpload } from "@/components/OfferForm";
import { Badge, Card, cx, Facts, Field, fmtDate } from "@/components/ui";
import { deskChoices } from "@/lib/desks/desks";
import type { Offer } from "@/lib/offers/access";
import { CHECKS, missingOf, readyToJoin, staleTerms, suggestRehire, type Joining } from "@/lib/offers/joining";
import { checksDocuments, mayDo, readsFile } from "@/lib/offers/reach";
import { listTemplates } from "@/lib/offers/templates";
import { managerChoices, pickLabel, structureChoices, type Viewer } from "@/lib/people/access";
import { showDay, toDay } from "@/lib/people/fields";
import type { SessionUser } from "@/lib/session";
import { acceptDocument, askAgain, holdJoining, liftHold, moveJoining, recordNoShow, removeJoiningTask, saveCheck, saveJoiningTask } from "../../offer-actions";

/* From accepted to the first day, and the letter after it. Shown on the offer, to whoever may see the offer. */

const REVIEW = { WAITING: ["To check", "amber"], ACCEPTED: ["Accepted", "green"], AGAIN: ["Asked again", "gray"] } as const;
const LINK = "font-semibold text-brand-700 hover:underline";
type Props = { o: Offer; j: Joining; base: string; viewer: Viewer };

export async function JoiningCards({ o, j, base, viewer, user }: Props & { user: Pick<SessionUser, "role" | "staff"> }) {
  const works = mayDo(user, "follow"), appoints = mayDo(user, "appoint"), checks = checksDocuments(user), letters = readsFile(user, "APPOINTMENT"), documents = readsFile(user, "DOCUMENT");
  const before = o.state === "ACCEPTED";
  const ready = readyToJoin(j) && !(await staleTerms(o, j.joinOn)).length;
  const missing = missingOf(j);
  const open = (to: string, label: string) => <Link href={`${base}?do=${to}`} scroll={false} className="btn-outline btn-sm">{label}</Link>;
  const late = j.tasks.filter((t) => !t.done && t.due < viewer.today).length;
  return (
    <div className="mb-6 grid items-start gap-6 lg:grid-cols-2">
      <div className="space-y-6">
        {before ? (
          <Card title="Joining" action={ready && <Badge tone="green">Ready to join</Badge>}>
            <Facts rows={[
              ["Joining date", <>{showDay(j.joinOn)}{j.moveReason && <span className="block font-normal text-ink-500">Moved: {j.moveReason}</span>}</>],
              ["Still needed", missing.length ? missing.join(", ") : "Nothing. They have sent everything."],
              ["Background check", <>{CHECKS[j.check]}{j.checkNote && <span className="block whitespace-pre-line font-normal text-ink-700">{j.checkNote}</span>}</>],
              ...(j.hold ? [["On hold", j.hold] as [string, string]] : []),
            ]} />
            {works && <div className="mt-5 flex flex-wrap gap-2">
              {open("move", "Move date")}{open("check", "Background check")}
              {j.hold ? <ActionButton action={liftHold.bind(null, o.id, o.revision)}>Lift hold</ActionButton> : open("hold", "Put on hold")}
            </div>}
            <p className="mt-4 text-sm text-ink-500">
              {j.hold ? "Lift the hold to record them as joined." : j.joinOn > viewer.today ? `You can record them as joined from ${showDay(j.joinOn)}.` : "Press Joined once they are here."} What they fill in goes on their employee record then.
            </p>
          </Card>
        ) : (
          <Card title="Appointment letter">
            {j.signedId ? (
              <>
                <p className="text-sm text-ink-700">{j.recordedById ? "Recorded as signed on paper" : `Signed by ${j.signedName}`} on {fmtDate(j.signedAt)}.</p>
                {letters && <p className="mt-3 flex flex-wrap gap-4 text-sm">{j.letter && !j.recordedById && <a href={`/api/offer-files/${j.letter.id}`} className={LINK}>Download letter</a>}<a href={`/api/offer-files/${j.signedId}`} className={LINK}>Download signed copy</a></p>}
              </>
            ) : (
              <>
                <p className="text-sm text-ink-700">{j.letter ? <>Waiting for them to sign. They find it where they sign in. {letters && <a href={`/api/offer-files/${j.letter.id}`} className={LINK}>Download letter</a>}</> : "They have none yet."}</p>
                {appoints && <div className="mt-4 flex flex-wrap gap-2">{open("letter", j.letter ? "Replace letter" : "Give a letter")}{open("signed", "Signed on paper")}</div>}
              </>
            )}
          </Card>
        )}
        <Card title="Documents" pad={false}>
          {j.documents.length === 0 ? <p className="p-5 text-sm text-ink-500">None were asked for.</p> : (
            <ul className="divide-y divide-ink-100">
              {j.documents.map((d) => {
                const files = j.files.filter((f) => f.documentId === d.id);
                return (
                  <li key={d.id} className="px-5 py-3 text-sm">
                    <p className="break-words font-medium text-ink-900">{d.name}{!d.required && <span className="font-normal text-ink-500"> (optional)</span>}</p>
                    {files.length === 0 && <p className="text-ink-500">Not sent yet</p>}
                    {files.map((f) => (
                      <div key={f.id} className="mt-2">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                          {documents ? <a href={`/api/offer-files/${f.id}`} className={`min-w-0 [overflow-wrap:anywhere] ${LINK}`}>{f.name}</a> : <span className="text-ink-700">Sent</span>}
                          <Badge tone={REVIEW[f.review][1]}>{REVIEW[f.review][0]}</Badge>
                          {checks && f.review !== "ACCEPTED" && <ActionButton action={acceptDocument.bind(null, o.id, o.revision, f.id)}>Accept<span className="sr-only"> {f.name}</span></ActionButton>}
                          {checks && f.review !== "AGAIN" && <Link href={`${base}?do=again&file=${f.id}`} scroll={false} className="btn-ghost btn-sm">Ask again<span className="sr-only"> for {f.name}</span></Link>}
                        </div>
                        {f.reviewReason && <p className="mt-1 break-words text-ink-700">{f.reviewReason}</p>}
                      </div>
                    ))}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
      <Card title={late ? `Tasks, ${late} late` : "Tasks"} action={works && open("task", "Add task")} pad={false}>
        {j.tasks.length === 0 ? <p className="p-5 text-sm text-ink-500">No tasks for this person.</p> : (
          <ul className="divide-y divide-ink-100">
            {j.tasks.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3 text-sm">
                <div className="min-w-0 flex-1 basis-48">
                  <p className={cx("break-words font-medium", t.done ? "text-ink-500 line-through" : "text-ink-900")}>{t.name}</p>
                  <p className="break-words text-ink-500">{t.ownerName} · by {showDay(t.due)}</p>
                </div>
                {!t.done && t.due < viewer.today && <Badge tone="red">Late</Badge>}
                <ActionButton action={tickJoiningTask.bind(null, t.id, !t.done)}>{t.done ? "Not done" : "Done"}<span className="sr-only"> {t.name}</span></ActionButton>
                {works && <Link href={`${base}?do=task&task=${t.id}`} scroll={false} className="btn-ghost btn-sm">Edit<span className="sr-only"> {t.name}</span></Link>}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

/** One thing at a time, opened above the offer. */
export async function JoiningPanel({ panel, o, j, base, viewer, file, task }: Props & { panel: string; file?: string; task?: string }) {
  const cancel = <Link href={base} scroll={false} className="btn-ghost btn-sm">Cancel</Link>;
  const hidden = { id: o.id, revision: o.revision };
  const who = Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />);
  const name = o.now.name;
  const why = (label: string) => <Field label={label}><textarea name="reason" className="input" rows={3} maxLength={500} required /></Field>;
  const simple = (title: string, action: Parameters<typeof ActionForm>[0]["action"], body: React.ReactNode, note: string, button: string, tone = "btn-primary") => (
    <Card title={title} action={cancel} className="mb-6">
      <ActionForm action={action}>{who}{body}<p className="mt-3 text-sm text-ink-500">{note}</p><div className="mt-4"><Submit className={tone}>{button}</Submit></div></ActionForm>
    </Card>
  );
  switch (panel) {
    case "move":
      return simple("Move joining date", moveJoining, <div className="grid gap-4 sm:grid-cols-2"><Field label="New joining date"><input name="joinOn" type="date" className="input" defaultValue={j.joinOn} required /></Field><Field label="Why"><input name="reason" className="input" maxLength={500} required /></Field></div>,
        "They see the new date, not why. Task dates move along. The offer they signed stays as it is.", "Move date");
    case "check":
      return simple("Background check", saveCheck, (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Where it stands"><select name="check" className="input" defaultValue={j.check}>{Object.entries(CHECKS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select></Field>
          <div className="sm:col-span-2"><Field label="Note (optional)"><textarea name="note" className="input" rows={3} maxLength={1000} defaultValue={j.checkNote ?? ""} /></Field></div>
        </div>
      ), "Only HR sees this. A concern doesn’t stop them joining. Putting them on hold does.", "Save");
    case "hold":
      return simple("Put on hold", holdJoining, why("Why"), "Nobody can record them as joined until the hold is lifted. They don’t see this.", "Put on hold");
    case "noshow":
      return simple("Did not join", recordNoShow, why("Why, as far as you know"), "This closes the offer for good. No employee record is made. What they sent is deleted 30 days later.", "Record as did not join", "btn-danger");
    case "again": {
      const f = j.files.find((x) => x.id === file);
      return f ? simple("Ask for it again", askAgain, <><input type="hidden" name="file" value={f.id} />{why(`What is wrong with ${f.name}`)}</>, "They read this, and send another.", "Ask again") : null;
    }
    case "task": {
      const t = j.tasks.find((x) => x.id === task), [people, desks] = await Promise.all([managerChoices(viewer), deskChoices()]);
      return (
        <Card title={t ? "Edit task" : "Add a task"} action={cancel} className="mb-6">
          <ActionForm action={saveJoiningTask}>
            {who}{t && <input type="hidden" name="task" value={t.id} />}
            <TaskFields people={people} desks={desks} value={t} person={t?.ownerId && t.ownerName} />
            <div className="mt-5"><Submit>{t ? "Save task" : "Add task"}</Submit></div>
          </ActionForm>
          {t && <ActionButton action={removeJoiningTask.bind(null, o.id, o.revision, t.id)} confirm="Remove this task?" className="btn-ghost btn-sm mt-2">Remove task</ActionButton>}
        </Card>
      );
    }
    case "letter":
      return (
        <Card title="Appointment letter" action={cancel} className="mb-6">
          <OfferUpload url={`/api/offers/${o.id}/appointment`} hidden={hidden} button="Give letter">
            {o.now.employerId ? <Field label="The agency’s own letter: PDF, up to 5 MB"><input name="file" type="file" accept=".pdf,application/pdf" className="block w-full text-sm" required /></Field> : <LetterChoice templates={await listTemplates()} source="their employee record as it is today" salary={!!o.drive?.opening?.mandate} />}
            <p className="mt-3 text-sm text-ink-500">{name} can read and sign it as soon as you save.{j.letter && " It takes the place of the one they have."}</p>
          </OfferUpload>
        </Card>
      );
    case "signed":
      return (
        <Card title="Signed on paper" action={cancel} className="mb-6">
          <OfferUpload url={`/api/offers/${o.id}/appointment`} hidden={{ ...hidden, signed: 1 }} button="Save signed letter">
            <Field label="Signed copy: PDF, JPG or PNG, up to 5 MB"><input name="file" type="file" accept=".pdf,.jpg,.jpeg,.png" className="block w-full text-sm" required /></Field>
            <p className="mt-3 text-sm text-ink-500">It stays marked as signed on paper, with your name.</p>
          </OfferUpload>
        </Card>
      );
    default: {
      const [ask, rehire] = await Promise.all([staleTerms(o, j.joinOn), suggestRehire(viewer, o, j)]);
      const [items, people] = ask.length ? await Promise.all([structureChoices(), managerChoices(viewer)]) : [{}, []];
      const missing = missingOf(j);
      return (
        <Card title={`${name} joined`} action={cancel} className="mb-6">
          <p className="mb-5 text-sm text-ink-700">This makes their employee record from the offer they accepted, from {showDay(j.joinOn)}.{missing.length > 0 && ` Still needed: ${missing.join(", ")}. You can go on without.`}</p>
          <JoinedForm hidden={hidden} found={rehire.found.map((p) => ({ id: p.id, label: `${pickLabel(p)}, who left on ${showDay(p.lastDay && toDay(p.lastDay))}` }))} more={rehire.hidden} ask={ask} choices={{ items, people }} />
        </Card>
      );
    }
  }
}
