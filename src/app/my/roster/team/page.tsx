import { notFound } from "next/navigation";
import { requireEmployee } from "@/lib/people/guard";
import RosterView, { type RosterQuery } from "@/components/RosterView";
import { PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Team roster" };

/** Whose turn it is, week by week, for those under the viewer. */
export default async function TeamRoster({ searchParams: s }: { searchParams: RosterQuery }) {
  const { viewer } = await requireEmployee();
  if (!viewer.reports.length) notFound();
  return (
    <>
      <PageHeader title="Team roster" subtitle="Fill a week from everyone’s usual days, change what differs, then publish it. Until then only those who make this roster see it." />
      <RosterView viewer={viewer} s={s} here="/my/roster/team" />
    </>
  );
}
