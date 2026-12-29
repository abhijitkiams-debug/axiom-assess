import { answerCorrections, answerExtra, answerSwapped } from "@/app/my/attendance-actions";
import AnswerList from "@/components/AnswerList";
import { hours, saysExtra } from "@/lib/attendance/day";
import type { Waiting } from "@/lib/attendance/fixes";
import type { SwapWaiting } from "@/lib/attendance/rosters";
import type { ListedDay } from "@/lib/attendance/views";
import { showDay } from "@/lib/people/fields";

/** Corrections of attendance that wait for the viewer's answer. */
export default function FixApprovals({ rows }: { rows: Waiting[] }) {
  return (
    <AnswerList title="Attendance corrections" action={answerCorrections} why="one" rows={rows.map((r) => ({
      id: r.id, who: r.name, day: r.day, body: <>
        <p className="break-words"><span className="font-semibold">{r.name}</span> <span className="text-ink-500">{r.number}</span></p>
        <p className="break-words">{showDay(r.day)}: {r.wants}.</p>
        {r.was && <p className="break-words text-ink-500">The day now: {r.was}.</p>}
        <p className="break-words text-ink-700">“{r.reason}”</p>
        <p className="text-ink-500">Asked {showDay(r.askedOn)}.</p>
      </>,
    }))} />
  );
}

/** Two people who agreed to change a day with each other. */
export function SwapApprovals({ rows }: { rows: SwapWaiting[] }) {
  return (
    <AnswerList title="Swapped days" action={answerSwapped} why="both" rows={rows.map((s) => ({
      id: s.id, who: `${s.from.name} and ${s.to.name}`, day: s.day, body: <>
        <p className="break-words"><span className="font-semibold">{s.from.name}</span> and <span className="font-semibold">{s.to.name}</span></p>
        <p>{showDay(s.day)}. Both agreed.</p>
        <p className="break-words">{s.from.name} takes: {s.to.says}.</p>
        <p className="break-words">{s.to.name} takes: {s.from.says}.</p>
      </>,
    }))} />
  );
}

/** Hours past the shift: they count as overtime only once approved. */
export function OvertimeAnswers({ rows }: { rows: ListedDay[] }) {
  return (
    <AnswerList title="Hours past the shift" action={answerExtra} rows={rows.map(({ id, name, number, day: d }) => ({
      id: `${id} ${d.day} ${d.extra} ${d.answered ?? "-"}`, who: name, day: d.day, was: d.answered === null ? undefined : d.answered === "APPROVED" ? "yes" : "no", body: <>
        <p className="break-words"><span className="font-semibold">{name}</span> <span className="text-ink-500">{number}</span></p>
        <p>{showDay(d.day)}: <span className="font-semibold">{saysExtra(d)}</span>.{!d.answered && d.overtime > 0 && ` ${hours(d.overtime)} of it is approved already.`}</p>
        <p className="break-words text-ink-500">{d.why}{d.minutes !== null && `. ${hours(d.minutes)} in all`}.</p>
      </>,
    }))} />
  );
}
