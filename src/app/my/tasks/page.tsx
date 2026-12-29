import type { ActionResult } from "@/app/console/actions";
import { ActionButton } from "@/components/forms";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";
import { ItemAnswer } from "@/components/MyItems";
import { myExitTasks } from "@/lib/exit/exits";
import { myTasks } from "@/lib/offers/joining";
import { showDay, type Day } from "@/lib/people/fields";
import { myItems, requireEmployee } from "@/lib/people/guard";
import { tickLeavingTask } from "../exit-actions";
import { tickJoiningTask } from "../joining-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "My tasks" };

type Task = { id: string; task: string; name: string; about: string; due: Day; done: boolean; tick: () => Promise<ActionResult> };

/** What the viewer has to do for people who join or leave. Nothing about them beyond name, role, place and date, and never why someone leaves. */
export default async function MyTasks() {
  const { viewer } = await requireEmployee();
  const [joining, leaving, held] = await Promise.all([myTasks(viewer), myExitTasks(viewer), myItems(viewer.employeeId!)]);
  const confirm = held.filter((h) => h.confirm);
  const tasks: Task[] = [
    ...joining.map((t) => ({ ...t, about: `${t.name}, ${t.role}, ${t.location}. ${t.joinOn > viewer.today ? "Joins" : "Joining date"} ${showDay(t.joinOn)}.${t.kind ? ` Have ready: ${t.kind}.` : ""}`, tick: tickJoiningTask.bind(null, t.id, !t.done) })),
    ...leaving.map((t) => ({ ...t, about: `${[t.name, t.role, t.location].filter(Boolean).join(", ")}. Last day ${showDay(t.lastDay)}.`, tick: tickLeavingTask.bind(null, t.id, !t.done) })),
  ].sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
  const list = (title: string, rows: Task[]) => rows.length > 0 && (
    <Card title={title} pad={false}>
      <ul className="divide-y divide-ink-100">
        {rows.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4 text-sm">
            <div className="min-w-0 flex-1 basis-56">
              <p className="break-words font-semibold text-ink-900">{t.task}</p>
              <p className="break-words text-ink-700">{t.about}</p>
              <p className="text-ink-500">By {showDay(t.due)}</p>
            </div>
            {!t.done && t.due < viewer.today && <Badge tone="red">Late</Badge>}
            <ActionButton action={t.tick}>{t.done ? "Not done" : "Done"}<span className="sr-only"> {t.task} for {t.name}</span></ActionButton>
          </li>
        ))}
      </ul>
    </Card>
  );
  return (
    <>
      <PageHeader title="My tasks" subtitle="What you confirm, and what you do for people who join or leave." />
      {tasks.length + confirm.length === 0 ? <Empty title="No tasks" body="They appear here when you are given something, or when someone you help is about to join or leave." />
        : <div className="space-y-6">
            {confirm.length > 0 && (
              <Card title="Do you have it?" pad={false}>
                <ul className="divide-y divide-ink-100">
                  {confirm.map((h) => (
                    <li key={h.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4 text-sm">
                      <div className="min-w-0 flex-1 basis-56"><p className="break-words font-semibold text-ink-900">{h.kind} {h.tag}</p><p className="break-words text-ink-500">{h.desk} gave it to you on {showDay(h.since)}</p></div>
                      <ItemAnswer item={h} />
                    </li>
                  ))}
                </ul>
              </Card>
            )}
{list("To do", tasks.filter((t) => !t.done))}{list("Done in the last 30 days", tasks.filter((t) => t.done))}</div>}
    </>
  );
}
