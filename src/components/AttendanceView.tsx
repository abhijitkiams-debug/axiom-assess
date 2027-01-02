import type { ReactNode } from "react";
import { clock, hours, PLACES, saysExtra, STATE_LABEL, STATE_TONE } from "@/lib/attendance/day";
import type { DayRow, MarkRow } from "@/lib/attendance/days";
import type { Fixed } from "@/lib/attendance/views";
import { showDay } from "@/lib/people/fields";
import { ActionForm, Submit } from "@/components/forms";
import { Looked } from "@/components/ReadOnly";
import { Badge, Card, Field } from "@/components/ui";
import { settle } from "@/app/console/attendance-actions";

const WAY = { IN: "In", OUT: "Out" } as const;
/** One mark: when, and where when that was kept. */
function Mark({ m, place }: { m: MarkRow; place?: string }) {
  return <span className="break-words">{m.way ? WAY[m.way] : "At"} <span className="tabular-nums">{clock(m.at)}</span>{m.source === "FILE" && ", from a device"}{m.late && ", sent late"}{m.place && m.place !== "SITE" && `, ${PLACES[m.place].toLowerCase()}`}{place && ` (${place})`}</span>;
}
export const DayBadge = ({ d }: { d: DayRow }) => <Badge tone={STATE_TONE[d.state]}>{d.state === "LEAVE" && d.leave.length ? d.leave[0].name : STATE_LABEL[d.state]}</Badge>;

/** What a day was and why, with its marks unless the reason has said them all. */
export function DayFacts({ d, places = {} }: { d: DayRow; places?: Record<string, string> }) {
  const said = d.why.toLowerCase();
  const more = d.marks.some((m) => places[m.id] || m.late || m.source === "FILE" || (m.place && m.place !== "SITE") || !m.way || !said.includes(`${m.way.toLowerCase()} ${clock(m.at)}`));
  return (
    <>
      <p className="break-words">{d.why}{d.minutes !== null && `. ${hours(d.minutes)}`}</p>
      {more && <p className="flex flex-wrap gap-x-4 gap-y-1 text-ink-500">{d.marks.map((m) => <Mark key={m.id} m={m} place={places[m.id]} />)}</p>}
      {d.extra > 0 && <p className="text-ink-700">{saysExtra(d)}{d.overtime > 0 ? `, ${d.overtime === d.extra ? "" : `${hours(d.overtime)} `}approved as overtime` : d.answered ? ", not counted as overtime" : ""}.</p>}
      {(d.odd.length > 0 || d.asked) &&<p className="flex flex-wrap gap-2">{d.odd.map((o) => <Badge key={o} tone="amber">{o}</Badge>)}{d.asked && <Badge tone="brand">Correction asked</Badge>}</p>}
    </>
  );
}

/** Someone's days, the latest first. `end`: what stands at the end of a row. `tick`: HR chooses days to settle. */
export function Days({ days, places, end, tick }: { days: DayRow[]; places?: Record<string, string>; end?: (d: DayRow) => ReactNode; tick?: (d: DayRow) => string }) {
  return (
    <ul className="divide-y divide-ink-100">
      {days.map((d) => (
        <li key={d.day} className="flex flex-wrap items-start gap-x-4 gap-y-2 px-5 py-3 text-sm">
          {tick && <input type="checkbox" name="row" value={tick(d)} aria-label={`Settle ${showDay(d.day)}`} className="mt-0.5 h-4 w-4 accent-brand-600" />}
          <span className="w-24 font-semibold">{showDay(d.day)}</span>
          <div className="min-w-0 flex-1 basis-56 space-y-1"><DayFacts d={d} places={places} /></div>
          <DayBadge d={d} />
          {end?.(d)}
        </li>
      ))}
    </ul>
  );
}

const FIX = { WAITING: ["Waiting", "amber"], APPROVED: ["Approved", "green"], DECLINED: ["Turned down", "red"], CANCELLED: ["Cancelled", "gray"] } as const;
export function Fixes({ rows, title, end }: { rows: Fixed[]; title: string; end?: (f: Fixed) => ReactNode }) {
  return (
    <Card title={title} pad={false}>
      <ul className="divide-y divide-ink-100">
        {rows.map((f) => (
          <li key={f.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 px-5 py-3 text-sm">
            <div className="min-w-0 flex-1 basis-56 space-y-1">
              <p className="break-words"><span className="font-semibold">{showDay(f.day)}</span>: {f.says}</p>
              <p className="break-words text-ink-700">“{f.reason}”</p>
              {f.answer && <p className="break-words text-ink-700">Answer: {f.answer}</p>}
              {f.by && <p className="text-ink-500">{f.kind === "COUNT" ? "Settled" : "Answered"} by {f.by}</p>}
            </div>
            <Badge tone={FIX[f.state][1]}>{FIX[f.state][0]}</Badge>
            {end?.(f)}
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** HR ticks days in `children` and says how they count. */
export function Settle({ children }: { children: ReactNode }) {
  return (<>
    <Looked>{children}</Looked>
    <ActionForm action={settle}>
      {children}
      <Card title="Settle the days ticked" className="mt-6">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="They count as"><select name="as" className="input" defaultValue="" required><option value="">Choose</option><option value="100">Present</option><option value="50">Half a day</option><option value="0">Absent</option><option value="times">Here at these times</option></select></Field>
          <Field label="In" hint="Only for times."><input type="time" name="inAt" className="input" /></Field>
          <Field label="Out" hint="Before the In means the next day."><input type="time" name="outAt" className="input" /></Field>
        </div>
        <div className="mt-4"><Field label="Why" hint="They see this. Their marks stay as they were."><input name="reason" className="input" maxLength={500} autoComplete="off" required /></Field></div>
        <div className="mt-4"><Submit>Settle</Submit></div>
      </Card>
    </ActionForm>
  </>);
}
