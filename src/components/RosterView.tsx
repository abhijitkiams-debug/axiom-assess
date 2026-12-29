import Link from "next/link";
import { ROSTER_PAGE, rosterTeams, rosterWeek, weekAsked } from "@/lib/attendance/rosters";
import type { Viewer } from "@/lib/people/access";
import { addDays, showDay } from "@/lib/people/fields";
import RosterGrid from "@/components/RosterGrid";
import { Empty, Field, Pager, pageOf } from "@/components/ui";

export type RosterQuery = Partial<Record<"team" | "week" | "page", string>>;

/** A team's week, for its managers and for HR. `here`: the page it stands on. */
export default async function RosterView({ viewer, s, here }: { viewer: Viewer; s: RosterQuery; here: string }) {
  const teams = await rosterTeams(viewer);
  if (!teams.length) return <Empty title="Nobody to make a roster for" body="People appear here once they work with you." />;
  const team = teams.find((t) => t.id === s.team) ?? teams[0], monday = weekAsked(viewer, s.week), page = Math.min(pageOf(s.page), Math.ceil(team.people / ROSTER_PAGE));
  const week = await rosterWeek(viewer, team.id, monday, page);
  const link = (x: Record<string, string>) => `${here}?${new URLSearchParams({ team: team.id, week: monday, ...x })}`;
  return (
    <>
      <form className="mb-6 flex flex-wrap items-end gap-3">
        {teams.length > 1 ? <div className="min-w-0 max-w-full basis-72"><Field label="Team of"><select key={team.id} name="team" className="input" defaultValue={team.id}>{teams.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.people.toLocaleString("en-IN")})</option>)}</select></Field></div> : <input type="hidden" name="team" value={team.id} />}
        <Field label="Any day of the week"><input key={monday} type="date" name="week" className="input" defaultValue={monday} required /></Field>
        <button className="btn-dark">Show</button>
      </form>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-xl font-semibold">{showDay(monday)} to {showDay(addDays(monday, 6))}</h2>
        <span className="flex gap-2"><Link href={link({ week: addDays(monday, -7) })} className="btn-outline btn-sm">Previous week</Link><Link href={link({ week: addDays(monday, 7) })} className="btn-outline btn-sm">Next week</Link></span>
      </div>
      <RosterGrid key={`${team.id} ${monday} ${page}`} team={team.id} week={week} />
      <Pager page={page} total={week.total} size={ROSTER_PAGE} link={(n) => link({ page: String(n) })} />
    </>
  );
}
