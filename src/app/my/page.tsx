import { prisma } from "@/lib/db";
import { personOn } from "@/lib/people/access";
import { COLUMN, FIELD_LABEL, FIELDS, showDay, toDay, TYPE_LABEL } from "@/lib/people/fields";
import { requireEmployee } from "@/lib/people/guard";
import { filesOf, missingOf, myJoining } from "@/lib/offers/joining";
import MyJoining from "@/components/MyJoining";
import { lettersOf } from "@/lib/exit/letters";
import Papers from "@/components/Papers";
import PrivateDetails from "@/components/PrivateDetails";
import { Card, Facts, PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";

/** Someone's own record as it is today. Planned changes and reasons are for HR to tell them, so they are not here; a confirmed last day is under Leaving. */
export default async function MyRecord({ searchParams: s }: { searchParams: { saved?: string } }) {
  const { viewer, id } = await requireEmployee();
  const p = await personOn(id, viewer.today);
  const [joining, papers, letters, items, manager, { version }] = await Promise.all([
    myJoining(viewer), filesOf(id), lettersOf(id, true),
    prisma.orgItem.findMany({ where: { id: { in: FIELDS.map((f) => p[COLUMN[f]]).filter((x): x is string => !!x) } }, select: { id: true, name: true } }),
    p.managerId ? prisma.employee.findUnique({ where: { id: p.managerId }, select: { name: true } }) : null,
    prisma.employee.findUniqueOrThrow({ where: { id }, select: { version: true } }),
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
        {letters.length > 0 && <Card title="Letters from HR"><ul className="space-y-2 text-sm">{letters.map((l) => <li key={l.id}><a href={`/api/employee-files/${l.id}`} className="break-words font-semibold text-brand-700 hover:underline">{l.name}</a></li>)}</ul></Card>}
        <Papers papers={papers} />
        <Card title="Private details"><PrivateDetails key={version} own version={version} canEdit /></Card>
      </div>
    </>
  );
}
