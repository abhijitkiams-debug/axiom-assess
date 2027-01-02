/** What every page needs to know about who is signed in, asked once a page: the frame around it and the page itself both use it. */
import "server-only";
import { cache } from "react";
import { interviews, isHiringAdmin } from "./access";
import { mayAgent } from "./agent/setup";
import { hasAttendance } from "./attendance/marks";
import { hasRoster } from "./attendance/rosters";
import { prisma } from "./db";
import { desksOf } from "./desks/desks";
import { paperSetup } from "./field/paper-list";
import { inboxOf } from "./inbox";
import { findFor, makeFor, menuOf, mineOf, tabGroups, type My, type Opener } from "./pages";
import type { Viewer } from "./people/access";
import { viewerOf } from "./people/guard";
import { staffPapers } from "./people/paper-list";
import type { SessionUser } from "./session";

type Box = Awaited<ReturnType<typeof inboxOf>>;
/** One request has one signed-in person. */
const kept = cache((): { opener?: Promise<Opener>; inbox?: Promise<Box> } => ({}));

export const inboxFor = (u: SessionUser): Promise<Box> => (kept().inbox ??= viewerOf(u).then((v) => inboxOf(u, v)));

/** What of their own side there is for them. Null for an account without a record. */
async function myOf(v: Viewer): Promise<My | null> {
  if (!v.employeeId) return null;
  const team = v.reports.length > 0;
  const [attendance, leave, roster, rules, shifts, desks] = await Promise.all([
    hasAttendance(v), prisma.leavePolicy.count({ where: { startsOn: { not: null } } }), hasRoster(v), team ? prisma.attendanceRule.count() : 0, team ? prisma.shift.count() : 0, v.employed ? desksOf(v) : [],
  ]);
  return { employed: v.employed, team, attendance, leave: leave > 0, roster, teamAttendance: rules > 0, teamRoster: shifts > 0, desk: desks.length > 0 };
}

/** What decides which pages they are offered. */
export const openerFor = (u: SessionUser): Promise<Opener> => (kept().opener ??= (async () => {
  const [grant, agent, field, staff, my] = await Promise.all([
    // HR, or a company-made role, has employee pages only once Company Admin says whose.
    u.role === "HR" || u.role === "STAFF" ? prisma.employeeAccess.findUnique({ where: { userId: u.id }, select: { everyone: true } }) : null,
    isHiringAdmin(u) ? mayAgent(u) : "no", paperSetup(), staffPapers(), viewerOf(u).then(myOf),
  ]);
  const admin = u.role === "SUPER_ADMIN";
  return { role: u.role, staff: u.staff ?? null, employees: admin || !!grant, allPeople: admin || !!grant?.everyone, agent: agent !== "no", fieldPapers: field.on, staffPapers: staff.on, my };
})());

/** Everything the frame draws. Only what this person is offered goes to the browser. */
export async function frameFor(u: SessionUser, side: "hr" | "my") {
  const { employeeId } = await viewerOf(u);
  const [x, inbox, photos] = await Promise.all([openerFor(u), inboxFor(u), employeeId ? prisma.employeePhoto.count({ where: { employeeId } }) : 0]);
  return {
    menu: side === "hr" ? menuOf(x) : [{ name: null, items: mineOf(x) }], tabs: side === "my" ? tabGroups(x) : [], make: makeFor(x), pages: findFor(x), waiting: inbox.rows.length,
    me: { id: employeeId, name: u.name, sign: u.email ?? u.loginId ?? "", photo: photos > 0 }, calendar: interviews(u),
    other: side === "hr" ? (x.my ? { href: "/my", label: "My work" } : null) : u.role === "EMPLOYEE" ? null : u.role === "CANDIDATE" ? { href: "/me", label: "My tests" } : { href: u.role === "RECRUITER" ? "/console/mandates" : "/console", label: "HR" },
  };
}
export type FrameFor = Awaited<ReturnType<typeof frameFor>>;
