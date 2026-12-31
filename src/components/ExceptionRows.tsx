import Link from "next/link";
import { answerAsked } from "@/app/console/mandate-actions";
import type { ExceptionRow } from "@/lib/field/exceptions";
import { addDays, showDay } from "@/lib/people/fields";
import { ActionForm, Submit } from "./forms";
import { Badge, Field, fmtDate } from "./ui";

const STATE = { ASKED: ["amber", "Waiting for HR"], YES: ["green", "Allowed"], NO: ["red", "Refused"], ENDED: ["gray", "Ended"] } as const;

/** Exceptions, each with its answer or, for HR, the form that gives one. `named`: where they are about several people. */
export default function ExceptionRows({ rows, reader, hr, today, named }: { rows: ExceptionRow[]; reader: string; hr: boolean; today: string; named?: boolean }) {
  return (
    <ul className="divide-y divide-ink-100">
      {rows.map((e) => (
        <li key={e.id} className="space-y-3 px-5 py-4 text-sm">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
            <span className="min-w-0 break-words font-semibold text-ink-900">{named && <><Link href={`/console/mandates/${e.mandateId}/${e.applicationId}`} className="hover:underline">{e.name}</Link>, {e.code}: </>}{e.what}</span>
            <Badge tone={STATE[e.state][0]}>{STATE[e.state][1]}{e.until && (e.state === "YES" || e.state === "ENDED") && ` until ${showDay(e.until)}`}</Badge>
          </div>
          <p className="whitespace-pre-line break-words text-ink-700">{e.why}</p>
          <p className="text-xs text-ink-500">Asked by {e.askedBy ?? "someone who has left"}, {fmtDate(e.askedAt)}{e.answeredBy && `. Answered by ${e.answeredBy}`}{e.answer && `: ${e.answer}`}</p>
          {e.state === "ASKED" && hr && (e.askedById === reader ? <p className="text-ink-500">You asked for this, so someone else in HR answers it.</p> : (
            <ActionForm action={answerAsked}>
              <input type="hidden" name="id" value={e.id} />
              <div className="grid items-start gap-3 sm:grid-cols-3">
                <Field label="Answer"><select name="says" className="input" required defaultValue=""><option value="">Choose</option><option value="yes">Allow</option><option value="no">Refuse</option></select></Field>
                <Field label="Last day, if allowed"><input name="until" type="date" className="input" min={today} max={addDays(today, 90)} defaultValue={addDays(today, 7)} /></Field>
                <Field label="Note"><input name="note" className="input" maxLength={500} autoComplete="off" /></Field>
              </div>
              <div className="mt-3"><Submit className="btn-primary btn-sm">Answer</Submit></div>
            </ActionForm>
          ))}
        </li>
      ))}
    </ul>
  );
}
