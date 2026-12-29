import Sidebar, { MobileNav, type NavItem } from "@/components/Sidebar";
import { fixesFor } from "@/lib/attendance/fixes";
import { swapsFor } from "@/lib/attendance/rosters";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { waitingFor as leaveWaiting } from "@/lib/leave/requests";
import { resignationsWaiting } from "@/lib/exit/exits";
import { letterAsks } from "@/lib/exit/requests";
import { waitingFor } from "@/lib/offers/access";
import { viewerFor } from "@/lib/people/access";
import { CONSOLE_ROLES, SUPER_ONLY_PAGES, isHiringAdmin, isSuperAdmin, isTeamRole } from "@/lib/access";

export default async function ConsoleLayout({ children }: { children: React.ReactNode }) {
  const user = await requireRole(...CONSOLE_ROLES);
  const hiring = isHiringAdmin(user);
  const college = user.collegeId ? await prisma.college.findUnique({ where: { id: user.collegeId }, select: { name: true } }) : null;
  const platform: Record<(typeof SUPER_ONLY_PAGES)[number], NavItem> = {
    "/console/admins": { href: "/console/admins", label: "Users", icon: "◉" },
    "/console/settings": { href: "/console/settings", label: "Settings", icon: "⚙" },
    "/console/pilots": { href: "/console/pilots", label: "Pilot requests", icon: "✉" },
  };
  const platformItems = isSuperAdmin(user) ? SUPER_ONLY_PAGES.map((p) => platform[p]) : [];
  // HR has employee pages only once Company Admin gives access.
  const employees = isSuperAdmin(user) || (user.role === "HR" && (await prisma.employeeAccess.count({ where: { userId: user.id } })) > 0);
  const viewer = employees ? await viewerFor(user) : null;
  const [waiting, leave, resigned, corrections, swaps, letters] = viewer ? await Promise.all([waitingFor(viewer), leaveWaiting(viewer), resignationsWaiting(viewer), fixesFor(viewer), swapsFor(viewer), letterAsks(viewer)]) : [0, [], 0, [], [], []];
  const fixes = [...corrections, ...swaps];
  const interviews = hiring || user.role === "INTERVIEWER";
  const linked = await prisma.employee.count({ where: { userId: user.id } });
  const myInterviews: NavItem[] = [
    ...(interviews ? [{ href: "/console/interviews", label: "My interviews", icon: "◷" }] : []),
    ...(linked ? [{ href: "/my", label: "My record", icon: "☺" }] : []),
  ];
  const items: NavItem[] = isTeamRole(user)
    ? [
        { href: "/console", label: "Overview", icon: "◎" },
        { href: "/console/assessments", label: "Assessments", icon: "▤" },
        ...myInterviews,
      ]
    : [
        { href: "/console", label: "Overview", icon: "◎" },
        { href: "/console/assessments", label: "Assessments", icon: "▤" },
        ...(employees ? [{ href: "/console/employees", label: "Employees", icon: "❖" }, { href: "/console/leave", label: leave.length ? `Leave (${leave.length} to answer)` : "Leave", icon: "☀" }, { href: "/console/attendance", label: fixes.length ? `Attendance (${fixes.length} to answer)` : "Attendance", icon: "◴" }, { href: "/console/groups", label: "Groups", icon: "◍" }, { href: "/console/policies", label: "Policies", icon: "§" }, { href: "/console/letters", label: letters.length ? `Letters (${letters.length} to answer)` : "Letters", icon: "¶" }] : []),
        ...(viewer?.scope === "all" ? [{ href: "/console/assets", label: "Assets", icon: "▣" }, { href: "/console/desks", label: "Desks", icon: "◫" }] : []),
        ...(hiring ? [{ href: "/console/questions", label: "Question bank", icon: "◇" }, { href: "/console/subjects", label: "Subjects", icon: "◈" }] : []),
        ...(hiring ? [{ href: "/console/colleges", label: "Colleges", icon: "▦" }] : []),
        ...platformItems.filter((i) => i.href !== "/console/settings"),
        { href: "/console/candidates", label: "Candidates", icon: "☰" },
        ...(hiring ? [{ href: "/console/openings", label: "Openings", icon: "⊕" }] : []),
        { href: "/console/drives", label: "Drives", icon: "⇶" },
        ...(employees ? [{ href: "/console/offers", label: waiting ? `Offers (${waiting} to approve)` : "Offers", icon: "✎" }, { href: "/console/joining", label: "Joining", icon: "⇥" }, { href: "/console/exits", label: resigned ? `Exits (${resigned} to answer)` : "Exits", icon: "⇤" }] : []),
        ...myInterviews,
        { href: "/console/monitor", label: "Live monitor", icon: "●" },
        { href: "/console/violations", label: "Proctoring review", icon: "⚑" },
        { href: "/console/results", label: "Results", icon: "▲" },
        { href: "/console/analytics", label: "Analytics", icon: "◔" },
        ...platformItems.filter((i) => i.href === "/console/settings"),
      ];
  const roleLabel = {
    SUPER_ADMIN: "Company Admin",
    HR: "HR",
    COLLEGE_ADMIN: `College Admin · ${college?.name ?? ""}`,
    INTERVIEWER: "Interviewer",
    VIEWER: "Viewer",
    CANDIDATE: "",
    EMPLOYEE: "",
  }[user.role];
  return (
    <div className="flex min-h-screen">
      <Sidebar items={items} user={user} roleLabel={roleLabel} calendarLink={interviews} />
      <div className="min-w-0 flex-1">
        <MobileNav items={items} />
        <main className="mx-auto max-w-7xl px-5 py-8 md:px-10 md:py-10">{children}</main>
      </div>
    </div>
  );
}
