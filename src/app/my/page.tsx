import Link from "next/link";
import { prisma } from "@/lib/db";
import { aboutOf } from "@/lib/people/about";
import { personOn } from "@/lib/people/access";
import { documentsOf } from "@/lib/people/documents";
import { COLUMN, FIELD_LABEL, FIELDS, showDay, STATUS_LABEL, toDay, TYPE_LABEL } from "@/lib/people/fields";
import { glanceOf } from "@/lib/people/glance";
import { myItems, requireEmployee } from "@/lib/people/guard";
import { shareOf } from "@/lib/people/look";
import { papersOfStaff } from "@/lib/people/papers";
import { papersOfEmployee } from "@/lib/field/papers";
import { missingOf, myJoining } from "@/lib/offers/joining";
import AboutCard from "@/components/AboutCard";
import AboutForm from "@/components/AboutForm";
import Documents from "@/components/Documents";
import { EmployeeParts, EmployeeTop, TimeCard } from "@/components/EmployeePage";
import MyItems from "@/components/MyItems";
import MyJoining from "@/components/MyJoining";
import MyTimeline from "@/components/MyTimeline";
import Opened from "@/components/Opened";
import PhotoForm from "@/components/PhotoForm";
import PrivateDetails from "@/components/PrivateDetails";
import Reminders from "@/components/Reminders";
import { missingPapers } from "@/components/StaffPapers";
import { myReminders } from "@/lib/agent/reminders";
import { Badge, Card, Facts, peopleTone } from "@/components/ui";

export const dynamic = "force-dynamic";

/** Someone's own record as it is today. Planned changes and reasons are for HR to tell them, so they are not here; a confirmed last day is under Leaving. */
export default async function MyRecord({ searchParams: s }: { searchParams: { saved?: string; edit?: string } }) {
  const { user, viewer, id } = await requireEmployee();
  const [p, reminders, mandate] = await Promise.all([personOn(id, viewer.today), myReminders(user.id), papersOfEmployee(user, id)]);
  const [joining, held, items, manager, { version }, photo, about, staff, details, glance, docs] = await Promise.all([
    myJoining(viewer), myItems(id),
    prisma.orgItem.findMany({ where: { id: { in: FIELDS.map((f) => p[COLUMN[f]]).filter((x): x is string => !!x) } }, select: { id: true, name: true } }),
    p.managerId ? prisma.employee.findUnique({ where: { id: p.managerId }, select: { name: true } }) : null,
    prisma.employee.findUniqueOrThrow({ where: { id }, select: { version: true } }),
    prisma.employeePhoto.count({ where: { employeeId: id } }),
    aboutOf(user, id), papersOfStaff(user, id), prisma.employeePrivate.count({ where: { employeeId: id } }),
    glanceOf(id, viewer.today, { time: true, policies: true }), documentsOf(id, "own", mandate),
  ]);
  const value = (f: (typeof FIELDS)[number]) =>
    f === "MANAGER" ? manager?.name : f === "EMPLOYMENT_TYPE" ? p.employmentType && TYPE_LABEL[p.employmentType] : items.find((i) => i.id === p[COLUMN[f]])?.name;
  const owed = missingPapers(staff), here = p.status !== "left";
  return (
    <>
      <EmployeeTop
        p={p} today={viewer.today} photo={photo > 0} about={about?.about} manager={manager?.name}
        line={[value("DESIGNATION"), value("DEPARTMENT"), value("LOCATION")].filter(Boolean).join(" · ")}
        share={about ? shareOf({ photo: photo > 0, about: about.about, details: details > 0, missing: staff?.asking ? owed.length : null }) : undefined}
        under={<Badge tone={peopleTone(p.status)}>{STATUS_LABEL[p.status]}</Badge>}
        tools={here && <Link href="/my?edit=photo" scroll={false} className="btn-outline no-print">{photo ? "Change photo" : "Add a photo"}</Link>}
      />
      <div className="my-5 space-y-5 empty:hidden">
        {s.saved && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Saved.</p>}
        {joining && <MyJoining joining={joining} documents={missingOf(joining).length > 0 || joining.files.some((f) => f.review === "AGAIN")} />}
        {s.edit === "photo" && here && <Opened key="photo"><Card title="Your photo" action={<Link href="/my" scroll={false} className="btn-ghost btn-sm">Done</Link>}><PhotoForm id={id} name={p.name} photo={photo > 0} /></Card></Opened>}
        {s.edit === "about" && about?.edits && <Opened key="about"><Card title="About you"><AboutForm key={about.version} id={id} version={about.version} about={about.about} back="/my" /></Card></Opened>}
      </div>
      <EmployeeParts parts={[
        about && { key: "about", title: "About", show: <AboutCard id={id} a={about} own edit={about.edits ? "/my?edit=about" : undefined} /> },
        { key: "work", title: "Work", show: (
          <Card title="Work">
            {p.status === "joining" && <p className="mb-4 text-sm text-ink-700">You join on {showDay(toDay(p.joinedOn))}. This is what you join with.</p>}
            <Facts rows={[...FIELDS.map((f): [string, string | null | undefined] => [FIELD_LABEL[f], value(f)]), ["Work email", p.workEmail], ["Joined", showDay(toDay(p.joinedOn))]]} />
            <p className="mt-5 text-sm text-ink-500">Something wrong here? Tell HR.</p>
          </Card>
        ) },
        { key: "documents", title: "Documents", show: (
          <Card title="Documents" pad={false} action={<Link href="/my/documents" className={owed.length ? "btn-primary btn-sm" : "btn-outline btn-sm"}>{owed.length ? "Send what is missing" : "All your documents"}</Link>}>
            {owed.length > 0 && <p className="border-b border-ink-100 px-5 py-4 text-sm text-ink-700">Still to send: {owed.join("; ")}.</p>}
            {docs.length ? <Documents docs={docs} /> : <p className="px-5 py-4 text-sm text-ink-500">A letter appears here when HR releases it.</p>}
          </Card>
        ) },
        { key: "timeline", title: "Timeline", show: <MyTimeline id={id} today={viewer.today} joinsOn={toDay(p.joinedOn)} /> },
        !!(glance.leave || glance.attendance || glance.policies) && { key: "time", title: "Time and leave", show: <TimeCard g={glance} leave={glance.leave ? "/my/leave" : undefined} attendance={glance.attendance ? "/my/attendance" : undefined} policies="/my/documents" /> },
        held.length > 0 && { key: "items", title: "Items", show: <MyItems items={held} /> },
        { key: "private", title: "Private details", show: <><Card title="Private details"><PrivateDetails key={version} own version={version} canEdit /></Card><Reminders {...reminders} staff /></> },
      ]} />
      {viewer.employed && <p className="mt-8 text-sm text-ink-500">To resign, or to see your last day, go to <Link href="/my/leaving" className="font-semibold text-brand-700 hover:underline">Leaving</Link>.</p>}
    </>
  );
}
