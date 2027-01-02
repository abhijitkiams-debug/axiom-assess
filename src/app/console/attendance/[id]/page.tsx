import { notFound } from "next/navigation";
import Link from "@/components/Link";
import { isHiringAdmin } from "@/lib/access";
import { isMonth, showMonth } from "@/lib/attendance/sheet";
import { personMonth } from "@/lib/attendance/views";
import { requirePeople } from "@/lib/people/guard";
import { Days, Fixes, Settle } from "@/components/AttendanceView";
import { Card, Empty, Field, PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";

/** One person's month, for HR who may see them in full. */
export default async function PersonAttendance({ params, searchParams: s }: { params: { id: string }; searchParams: { month?: string } }) {
  const { viewer, user } = await requirePeople("TIME", "SEE"); // settling a day answers a correction, which a company-made role never does
  const now = viewer.today.slice(0, 7), month = isMonth(s.month) && s.month <= now ? s.month : now;
  if (viewer.selves.includes(params.id)) return <Empty title="This is you" body="Your own attendance is under My record. Someone else has to settle your days." action={<a href="/my/attendance" className="btn-outline">My attendance</a>} />;
  const m = await personMonth(viewer, params.id, month);
  if (!m?.hr) notFound();
  const { id, name, number } = m.person;
  return (
    <>
      <PageHeader title={<span className="break-words">{name}</span>} subtitle={`Attendance, ${showMonth(month)} · ${number}`} actions={<><Link href="/console/attendance" className="btn-ghost">Attendance</Link><Link href={`/console/employees/${id}`} className="btn-outline">Employee record</Link></>} />
      <form className="mb-6 flex flex-wrap items-end gap-3"><Field label="Month"><input key={month} type="month" name="month" className="input" defaultValue={month} max={now} required /></Field><button className="btn-dark">Show</button></form>
      {m.days.length === 0 ? <Empty title="No days in this month" body="They weren’t working here then." /> : (
        <div className="space-y-6">
          {isHiringAdmin(user) ? <Settle><Card pad={false}><Days days={m.days.toReversed()} places={m.places} tick={(d) => `${id} ${d.day}`} /></Card></Settle>
            : <Card pad={false}><Days days={m.days.toReversed()} places={m.places} /></Card>}
          {m.fixes.length > 0 && <Fixes title="Corrections" rows={m.fixes} />}
        </div>
      )}
    </>
  );
}
