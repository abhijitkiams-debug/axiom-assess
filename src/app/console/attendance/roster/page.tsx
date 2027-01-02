import Link from "next/link";
import { requirePeople } from "@/lib/people/guard";
import RosterView, { type RosterQuery } from "@/components/RosterView";
import { PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";

/** Rosters of every team whose people the viewer looks after. */
export default async function Rosters({ searchParams: s }: { searchParams: RosterQuery }) {
  const { viewer } = await requirePeople("TIME", "SEE");
  return (
    <>
      <PageHeader title="Rosters" subtitle="Fill a week from everyone’s usual days, change what differs, then publish it. Managers do the same for their own teams." actions={<Link href="/console/attendance" className="btn-ghost">Attendance</Link>} />
      <RosterView viewer={viewer} s={s} here="/console/attendance/roster" />
    </>
  );
}
