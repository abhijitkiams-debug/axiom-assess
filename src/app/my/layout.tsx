import Link from "next/link";
import { Logo } from "@/components/Logo";
import MyNav from "@/components/MyNav";
import { countToSend } from "@/lib/agent/list";
import { fixesFor } from "@/lib/attendance/fixes";
import { hasAttendance } from "@/lib/attendance/marks";
import { rosterMenu, swapsFor } from "@/lib/attendance/rosters";
import { prisma } from "@/lib/db";
import { deskMenu } from "@/lib/desks/assets";
import { helpMenu, unread as unreadReplies } from "@/lib/desks/questions";
import { waitingFor } from "@/lib/leave/requests";
import { myExitTasks, teamExits } from "@/lib/exit/exits";
import { viewsWanted } from "@/lib/exit/probation";
import { myTasks } from "@/lib/offers/joining";
import { myItems, requireEmployee } from "@/lib/people/guard";
import { toAccept } from "@/lib/policies/policies";
import { homeFor } from "@/lib/session";

export const metadata = { title: "My record" };

export default async function MyLayout({ children }: { children: React.ReactNode }) {
  const { user, viewer } = await requireEmployee();
  const [toSend, joining, leaving, leave, asks, views, exits, fixes, marks, rules, swaps, roster, shifts, unread, held, desk, replies, questions] = await Promise.all([
    countToSend(user.id),
    myTasks(viewer), myExitTasks(viewer), prisma.leavePolicy.count({ where: { startsOn: { not: null } } }), waitingFor(viewer), viewsWanted(viewer), teamExits(viewer), fixesFor(viewer), hasAttendance(viewer), prisma.attendanceRule.count(),
    swapsFor(viewer), rosterMenu(viewer), prisma.shift.count(), toAccept(viewer), myItems(viewer.employeeId!), deskMenu(viewer), unreadReplies(viewer.employeeId!), helpMenu(viewer),
  ]);
  const confirm = held.filter((h) => h.confirm).length, tasks = joining.length + leaving.length + confirm, open = [...joining, ...leaving].filter((t) => !t.done).length + confirm;
  const waiting = asks.length + views.length + fixes.length + swaps.length + exits.filter((e) => e.state === "ASKED").length;
  const items = [
    { href: "/my", label: "My record" },
    ...(toSend ? [{ href: "/my/to-send", label: `To send (${toSend})` }] : []),
    { href: "/my/documents", label: unread ? `Documents (${unread})` : "Documents" },
    ...(marks ? [{ href: "/my/attendance", label: "Attendance" }] : []),
    ...(roster.has ? [{ href: "/my/roster", label: roster.asked ? `My roster (${roster.asked})` : "My roster" }] : []),
    ...(leave ? [{ href: "/my/leave", label: "My leave" }] : []),
    ...(waiting || exits.length || (leave && viewer.reports.length) ? [{ href: "/my/approvals", label: waiting ? `Approvals (${waiting})` : "Approvals" }] : []),
    ...(leave && viewer.employed ? [{ href: "/my/calendar", label: "Calendar" }] : []),
    ...(tasks ? [{ href: "/my/tasks", label: open ? `My tasks (${open})` : "My tasks" }] : []),
    { href: "/my/help", label: replies ? `Help (${replies})` : "Help" },
    ...(desk.on ? [{ href: "/my/desk", label: desk.waiting + questions ? `My desk (${desk.waiting + questions})` : "My desk" }] : []),
    ...(viewer.reports.length ? [{ href: "/my/team", label: "My team" }, ...(rules ? [{ href: "/my/attendance/team", label: "Team attendance" }] : []), ...(shifts ? [{ href: "/my/roster/team", label: "Team roster" }] : [])] : []),
    ...(viewer.employed ? [{ href: "/my/directory", label: "Directory" }, { href: "/my/chart", label: "Organisation" }, { href: "/my/refer", label: "Refer someone" }, { href: "/my/leaving", label: "Leaving" }] : []),
  ];
  return (
    <div className="min-h-screen">
      <header className="no-print sticky top-0 z-30 border-b border-ink-100 bg-white/85 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-3">
          <Link href="/my"><Logo /></Link>
          <div className="flex items-center gap-4 sm:order-last">
            {user.role !== "EMPLOYEE" && <Link href={homeFor(user.role)} className="text-xs text-ink-500 hover:text-ink-800">{user.role === "CANDIDATE" ? "My tests" : "Console"}</Link>}
            <a href="/account/password" className="text-xs text-ink-500 hover:text-ink-800">Password</a>
            <form action="/api/auth/logout" method="post"><button className="btn-outline btn-sm">Sign out</button></form>
          </div>
          <MyNav items={items} />
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-5 py-8 md:py-10">{children}</main>
    </div>
  );
}
