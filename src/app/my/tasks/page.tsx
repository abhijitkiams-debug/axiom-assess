import { ActionButton } from "@/components/forms";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";
import { myTasks, type MyTask } from "@/lib/offers/joining";
import { showDay } from "@/lib/people/fields";
import { requireEmployee } from "@/lib/people/guard";
import { tickJoiningTask } from "../joining-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "My tasks" };

/** What the viewer has to do for people who are joining. Nothing about them beyond the five facts in FR-B6. */
export default async function MyTasks() {
  const { viewer } = await requireEmployee();
  const tasks = await myTasks(viewer);
  const list = (title: string, rows: MyTask[]) => rows.length > 0 && (
    <Card title={title} pad={false}>
      <ul className="divide-y divide-ink-100">
        {rows.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4 text-sm">
            <div className="min-w-0 flex-1 basis-56">
              <p className="break-words font-semibold text-ink-900">{t.task}</p>
              <p className="break-words text-ink-700">{t.name}, {t.role}, {t.location}. {t.joinOn > viewer.today ? "Joins" : "Joining date"} {showDay(t.joinOn)}.</p>
              <p className="text-ink-500">By {showDay(t.due)}</p>
            </div>
            {!t.done && t.due < viewer.today && <Badge tone="red">Late</Badge>}
            <ActionButton action={tickJoiningTask.bind(null, t.id, !t.done)}>{t.done ? "Not done" : "Done"}<span className="sr-only"> {t.task} for {t.name}</span></ActionButton>
          </li>
        ))}
      </ul>
    </Card>
  );
  return (
    <>
      <PageHeader title="My tasks" subtitle="What you do for people who are joining." />
      {tasks.length === 0 ? <Empty title="No tasks" body="They appear here when someone you help is about to join." />
        : <div className="space-y-6">{list("To do", tasks.filter((t) => !t.done))}{list("Done in the last 30 days", tasks.filter((t) => t.done))}</div>}
    </>
  );
}
