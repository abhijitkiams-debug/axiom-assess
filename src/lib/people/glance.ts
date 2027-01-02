/** A line each of leave, this month's attendance and policies, for somebody's page (employee-profile FR-14), read with the code of their own pages. The caller has checked who asks. */
import { daysOf } from "../attendance/days";
import { prisma } from "../db";
import { showDays } from "../leave/show";
import { leaveFor } from "../leave/views";
import { toAccept } from "../policies/policies";
import type { Day } from "./fields";

/** Null: it isn't kept for this person, or not asked for here. */
export type Glance = { leave: string | null; attendance: string | null; policies: number | null };
export async function glanceOf(id: string, today: Day, asks: { time: boolean; policies: boolean }, now = new Date()): Promise<Glance> {
  const [leave, days, policies] = await Promise.all([
    asks.time ? leaveFor(id, today) : null,
    asks.time ? daysOf(prisma, [id], `${today.slice(0, 7)}-01`, today, today, now) : null,
    asks.policies ? toAccept({ employeeId: id, today }) : null,
  ]);
  const kept = leave?.types.filter((t) => t.left !== null) ?? [], marked = days?.get(id)?.days.filter((d) => d.rule) ?? [];
  const sum = (of: "present" | "onLeave" | "absent") => marked.reduce((n, d) => n + d[of], 0), odd = marked.filter((d) => d.state === "INCOMPLETE").length;
  const said = ([["present", sum("present")], ["on leave", sum("onLeave")], ["absent", sum("absent")]] as const).filter(([what, n]) => n || what === "present").map(([what, n]) => `${showDays(n)} ${what}`);
  return {
    leave: kept.length ? kept.map((t) => `${t.name} ${showDays(t.left!)}`).join(", ") : null,
    attendance: marked.length ? [...said, ...(odd ? [`${odd} incomplete`] : [])].join(", ") : null,
    policies,
  };
}
