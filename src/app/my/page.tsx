import Link from "next/link";
import { prisma } from "@/lib/db";
import { personOn } from "@/lib/people/access";
import { COLUMN, FIELD_LABEL, FIELDS, showDay, toDay, TYPE_LABEL } from "@/lib/people/fields";
import { myItems, requireEmployee } from "@/lib/people/guard";
import { missingOf, myJoining } from "@/lib/offers/joining";
import MyItems from "@/components/MyItems";
import MyJoining from "@/components/MyJoining";
import MyTimeline from "@/components/MyTimeline";
import PhotoForm from "@/components/PhotoForm";
import PrivateDetails from "@/components/PrivateDetails";
import Reminders from "@/components/Reminders";
import { myReminders } from "@/lib/agent/reminders";
import { Card, Facts, PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";

/** Someone's own record as it is today. Planned changes and reasons are for HR to tell them, so they are not here; a confirmed last day is under Leaving. */
export default async function MyRecord({ searchParams: s }: { searchParams: { saved?: string } }) {
  const { user, viewer, id } = await requireEmployee();
  const [p, reminders] = await Promise.all([personOn(id, viewer.today), myReminders(user.id)]);
  const [joining, held, items, manager, { version }, photo] = await Promise.all([
    myJoining(viewer), myItems(id),
    prisma.orgItem.findMany({ where: { id: { in: FIELDS.map((f) => p[COLUMN[f]]).filter((x): x is string => !!x) } }, select: { id: true, name: true } }),
    p.managerId ? prisma.employee.findUnique({ where: { id: p.managerId }, select: { name: true } }) : null,
    prisma.employee.findUniqueOrThrow({ where: { id }, select: { version: true } }),
    prisma.employeePhoto.count({ where: { employeeId: id } }),
  ]);
  const value = (f: (typeof FIELDS)[number]) =>
    f === "MANAGER" ? manager?.name : f === "EMPLOYMENT_TYPE" ? p.employmentType && TYPE_LABEL[p.employmentType] : items.find((i) => i.id === p[COLUMN[f]])?.name;
  return (
    <>
      <PageHeader title={p.name} subtitle={[p.number, value("DESIGNATION"), value("LOCATION")].filter(Boolean).join(" · ")} />
      {s.saved && <p role="status" className="mb-6 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Saved.</p>}
      <div className="space-y-6">
        {joining && <MyJoining joining={joining} documents={missingOf(joining).length > 0 || joining.files.some((f) => f.review === "AGAIN")} />}
        <Card title="Work">
          {p.status === "joining" && <p className="mb-4 text-sm text-ink-700">You join on {showDay(toDay(p.joinedOn))}. This is what you join with.</p>}
          <Facts rows={[...FIELDS.map((f): [string, string | null | undefined] => [FIELD_LABEL[f], value(f)]), ["Work email", p.workEmail], ["Joined", showDay(toDay(p.joinedOn))]]} />
          <p className="mt-5 text-sm text-ink-500">Something wrong here? Tell HR.</p>
        </Card>
        <MyTimeline id={id} today={viewer.today} joinsOn={toDay(p.joinedOn)} />
        <p className="text-sm"><Link href="/my/documents" className="font-semibold text-brand-700 hover:underline">All your documents</Link></p>
        <Card title="Your photo"><PhotoForm id={id} name={p.name} photo={photo > 0} /></Card>
        <MyItems items={held} />
        <Reminders {...reminders} staff />
        <Card title="Private details"><PrivateDetails key={version} own version={version} canEdit /></Card>
      </div>
    </>
  );
}
