import { randomUUID } from "node:crypto";
import { isDay, showDay } from "@/lib/people/fields";
import { requireEmployee } from "@/lib/people/guard";
import { holidaysFor, leaveFor } from "@/lib/leave/views";
import { ActionButton } from "@/components/forms";
import LeaveForm from "@/components/LeaveForm";
import { Balances, Requests } from "@/components/LeaveView";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";
import { askForLeave, planMyLeave, takeHoliday } from "../leave-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "My leave" };

export default async function MyLeave({ searchParams: s }: { searchParams: { on?: string } }) {
  const { viewer, id } = await requireEmployee();
  const on = isDay(s.on) && s.on > viewer.today && s.on <= `${Number(viewer.today.slice(0, 4)) + 2}-12-31` ? s.on : viewer.today;
  const [leave, holidays] = await Promise.all([leaveFor(id, viewer.today, on), holidaysFor(viewer)]);
  const types = leave.types.filter((t) => t.canAsk).map(({ id, name, halfDays }) => ({ id, name, halfDays }));
  return (
    <>
      <PageHeader title="My leave" />
      {!leave.policyId && !leave.types.length ? <Empty title="Leave isn’t set up for you yet." body="Ask HR." /> : (
        <div className="grid items-start gap-6 md:grid-cols-2">
          <Balances leave={leave} on={on} today={viewer.today} />
          <Card title="Ask for leave">{types.length ? <LeaveForm types={types} action={askForLeave} plan={planMyLeave} formKey={randomUUID()} /> : <p className="text-sm text-ink-500">Ask HR to record your leave.</p>}</Card>
        </div>
      )}
      <div className="mt-6 grid items-start gap-6 md:grid-cols-2">
        <Requests leave={leave} today={viewer.today} />
        {holidays.rows.length > 0 && (
          <Card title="Holidays" pad={false}>
            {holidays.most > 0 && holidays.rows.some((h) => h.optional) && <p className="border-b border-ink-100 px-5 py-3 text-sm text-ink-500">You can take {holidays.most} optional {holidays.most === 1 ? "holiday" : "holidays"} in a leave year.</p>}
            <ul className="divide-y divide-ink-100">
              {holidays.rows.map((h) => (
                <li key={h.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3 text-sm">
                  <span className="w-28 text-ink-500">{showDay(h.day)}</span>
                  <span className="min-w-0 flex-1 basis-40 break-words font-medium">{h.name}</span>
                  {h.optional && <Badge tone={h.picked ? "green" : "gray"}>{h.picked ? "You take this one" : "Optional"}</Badge>}
                  {h.optional && holidays.most > 0 && h.open && <ActionButton action={takeHoliday.bind(null, h.id, !h.picked)}>{h.picked ? "Give it back" : "Take it"}<span className="sr-only"> {h.name}</span></ActionButton>}
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </>
  );
}
