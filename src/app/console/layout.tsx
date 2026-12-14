import Sidebar, { MobileNav, type NavItem } from "@/components/Sidebar";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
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
  const interviews = hiring || user.role === "INTERVIEWER";
  const myInterviews: NavItem[] = interviews ? [{ href: "/console/interviews", label: "My interviews", icon: "◷" }] : [];
  const items: NavItem[] = isTeamRole(user)
    ? [
        { href: "/console", label: "Overview", icon: "◎" },
        { href: "/console/assessments", label: "Assessments", icon: "▤" },
        ...myInterviews,
      ]
    : [
        { href: "/console", label: "Overview", icon: "◎" },
        { href: "/console/assessments", label: "Assessments", icon: "▤" },
        ...(hiring ? [{ href: "/console/questions", label: "Question Bank", icon: "◇" }, { href: "/console/subjects", label: "Subjects", icon: "◈" }] : []),
        ...(hiring ? [{ href: "/console/colleges", label: "Colleges", icon: "▦" }] : []),
        ...platformItems.filter((i) => i.href !== "/console/settings"),
        { href: "/console/candidates", label: "Candidates", icon: "☰" },
        { href: "/console/drives", label: "Drives", icon: "⇶" },
        ...myInterviews,
        { href: "/console/monitor", label: "Live Monitor", icon: "●" },
        { href: "/console/violations", label: "Proctoring Review", icon: "⚑" },
        { href: "/console/results", label: "Results & Rankings", icon: "▲" },
        { href: "/console/analytics", label: "Analytics", icon: "◔" },
        ...platformItems.filter((i) => i.href === "/console/settings"),
      ];
  const roleLabel = {
    SUPER_ADMIN: "Super Admin",
    HR: "HR",
    COLLEGE_ADMIN: `College Admin · ${college?.name ?? ""}`,
    INTERVIEWER: "Interviewer",
    VIEWER: "Viewer",
    CANDIDATE: "",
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
