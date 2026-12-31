import type { ActionResult } from "@/app/console/actions";
import type { Choices, Mine } from "@/lib/interview-times/mine";
import { fmtSlot } from "@/lib/interviews";
import InterviewAnswer, { Answers } from "./InterviewAnswer";
import { Badge } from "./ui";

const STATE: Record<Mine["state"], [string, Parameters<typeof Badge>[0]["tone"], (x: Mine) => string]> = {
  ask: ["Please answer", "amber", (x) => `Does this time suit you? You’d talk with ${x.interviewer}. Answer within two working days, or the time is given back.`],
  waiting: ["Waiting for your interviewer", "gray", (x) => `You said yes. It’s booked once ${x.interviewer} says yes too.`],
  booked: ["Booked", "green", (x) => `You’ll talk with ${x.interviewer}. ${x.link ? "Join with the link below." : "The link to join will appear here."}`],
  over: ["Over", "gray", () => "Thank you for coming. We’ll tell you what comes next."],
  looking: ["Finding a time", "gray", () => "We’re looking for a time. It will appear here."],
  hr: ["No time yet", "gray", () => "HR will arrange a time with you."],
};

/** A candidate's own interviews, on their status page and at home. `answer` and `times` say whose, on the server. */
export default function YourInterviews({ list, answer, times, named }: { list: Mine[]; answer: (id: string) => (x: unknown) => Promise<ActionResult>; times: (id: string) => () => Promise<Choices>; named?: boolean }) {
  return (
    <Answers className="space-y-4">
      {list.map((x) => {
        const [label, tone, says] = STATE[x.state], live = x.state === "ask" || x.state === "waiting" || (x.state === "booked" && x.startsAt! > new Date());
        return (
          <section key={x.id} className="card p-6 md:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-xl font-semibold text-ink-900">Your interview</h2>
              <Badge tone={tone}>{label}</Badge>
            </div>
            {named && <p className="mt-1 break-words text-sm text-ink-500">{x.job}</p>}
            {x.startsAt && <p className="mt-3 text-lg font-semibold tabular-nums text-ink-900">{fmtSlot(x.startsAt)}<span className="block text-sm font-normal text-ink-500">Indian time, {x.minutes} minutes</span></p>}
            <p className="mt-2 text-sm text-ink-700">{says(x)}</p>
            {x.link && <a href={x.link} target="_blank" rel="noopener noreferrer" className="btn-primary btn-sm mt-4">Join the interview</a>}
            {live && <div className="mt-5"><InterviewAnswer startsAt={x.startsAt!.toISOString()} asked={x.asked?.toISOString() ?? ""} held={x.state !== "booked"} yes={x.state === "waiting"} fixed={x.fixed} of={x.job} act={answer(x.id)} times={times(x.id)} /></div>}
          </section>
        );
      })}
    </Answers>
  );
}
