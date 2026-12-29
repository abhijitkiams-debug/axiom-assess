import { myRoster, type MySwap } from "@/lib/attendance/rosters";
import { showDay, weekday } from "@/lib/people/fields";
import { requireEmployee } from "@/lib/people/guard";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import { Badge, Card, Empty, Field, PageHeader } from "@/components/ui";
import { agreeToSwap, askToSwap, dropSwap } from "../attendance-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "My roster" };

const STATE = { ASKED: ["Waiting for them", "amber"], AGREED: ["Waiting for approval", "amber"], APPROVED: ["Swapped", "green"], DECLINED: ["Turned down", "red"] } as const;
const open = (s: MySwap) => s.state === "ASKED" || s.state === "AGREED";
const Trade = ({ s }: { s: MySwap }) => (s.gives && s.takes ? <p className="break-words">You give: {s.gives}. You take: {s.takes}.</p> : null);

/** One's own published days of the next four weeks, and changing one with a colleague. */
export default async function MyRoster() {
  const { viewer } = await requireEmployee();
  const { days, asked, swaps } = await myRoster(viewer), others = swaps.filter((s) => !asked.includes(s));
  return (
    <>
      <PageHeader title="My roster" subtitle="Your days for the next four weeks." />
      {days.length === 0 ? <Empty title="No roster yet" body="Your days appear here once your manager publishes them. Until then your usual days hold." /> : (
        <div className="space-y-6">
          {asked.length > 0 && (
            <Card title="Asked of you" pad={false}>
              <ul className="divide-y divide-ink-100">
                {asked.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-start gap-3 px-5 py-4 text-sm">
                    <div className="min-w-0 flex-1 basis-56 space-y-1"><p className="break-words"><span className="font-semibold">{s.name}</span> asks to swap {weekday(s.day)} {showDay(s.day)}.</p><Trade s={s} /></div>
                    <span className="flex gap-2">
                      <ActionButton action={agreeToSwap.bind(null, s.id, true)} className="btn-primary btn-sm">Agree<span className="sr-only"> to swap {showDay(s.day)} with {s.name}</span></ActionButton>
                      <ActionButton action={agreeToSwap.bind(null, s.id, false)}>Turn down<span className="sr-only"> {s.name}, {showDay(s.day)}</span></ActionButton>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="border-t border-ink-100 px-5 py-3 text-sm text-ink-500">Nothing changes until your manager has approved it as well.</p>
            </Card>
          )}
          {others.length > 0 && (
            <Card title="Your swaps" pad={false}>
              <ul className="divide-y divide-ink-100">
                {others.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-start gap-3 px-5 py-4 text-sm">
                    <div className="min-w-0 flex-1 basis-56 space-y-1"><p className="break-words">{weekday(s.day)} {showDay(s.day)} with <span className="font-semibold">{s.name}</span></p>{open(s) && <Trade s={s} />}{s.answer && <p className="break-words text-ink-700">Answer: {s.answer}</p>}</div>
                    <Badge tone={STATE[s.state][1]}>{STATE[s.state][0]}</Badge>
                    {open(s) && <ActionButton action={dropSwap.bind(null, s.id)} className="btn-ghost btn-sm">Cancel<span className="sr-only"> the swap of {showDay(s.day)} with {s.name}</span></ActionButton>}
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <Card pad={false}>
            <ul className="divide-y divide-ink-100">
              {days.map((d) => (
                <li key={d.day} className="px-5 py-3 text-sm">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span className="w-32 font-semibold">{weekday(d.day)} {showDay(d.day)}</span>
                    <span className="min-w-0 flex-1 basis-48 break-words">{d.holiday !== undefined ? `Holiday: ${d.holiday}` : d.says}</span>
                    {d.day === viewer.today && <Badge tone="brand">Today</Badge>}
                    {d.changed && <Badge tone="amber">Changed</Badge>}
                  </div>
                  {d.with.length > 0 && !swaps.some((s) => s.mine && s.day === d.day && open(s)) && (
                    <details className="mt-1">
                      <summary className="w-fit cursor-pointer rounded text-ink-500 hover:text-ink-800">Swap this day<span className="sr-only">, {showDay(d.day)}</span></summary>
                      <ActionForm action={askToSwap} className="mt-3 max-w-md">
                        <input type="hidden" name="day" value={d.day} />
                        <Field label="With"><select name="with" className="input" defaultValue="" required><option value="">Choose</option>{d.with.map((p) => <option key={p.id} value={p.id}>{p.name}: {p.says}</option>)}</select></Field>
                        <div className="mt-3"><Submit className="btn-primary btn-sm" pending="Asking…">Ask them</Submit></div>
                      </ActionForm>
                    </details>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}
    </>
  );
}
