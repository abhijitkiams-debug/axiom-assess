import Sidebar, { MobileNav, type NavItem } from "@/components/Sidebar";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";

export default async function ConsoleLayout({ children }: { children: React.ReactNode }) {
  const user = await requireRole("SUPER_ADMIN", "COLLEGE_ADMIN");
  const isSuper = user.role === "SUPER_ADMIN";
  const college = user.collegeId ? await prisma.college.findUnique({ where: { id: user.collegeId }, select: { name: true } }) : null;
  const items: NavItem[] = [
    { href: "/console", label: "Overview", icon: "◎" },
    { href: "/console/assessments", label: "Assessments", icon: "▤" },
    ...(isSuper ? [{ href: "/console/questions", label: "Question Bank", icon: "◇" }] : []),
    ...(isSuper ? [{ href: "/console/subjects", label: "Subjects", icon: "◈" }] : []),
    ...(isSuper ? [{ href: "/console/colleges", label: "Colleges", icon: "▦" }] : []),
    ...(isSuper ? [{ href: "/console/admins", label: "Administrators", icon: "◉" }] : []),
    { href: "/console/candidates", label: "Candidates", icon: "☰" },
    { href: "/console/monitor", label: "Live Monitor", icon: "●" },
    { href: "/console/violations", label: "Proctoring Review", icon: "⚑" },
    { href: "/console/results", label: "Results & Rankings", icon: "▲" },
    { href: "/console/analytics", label: "Analytics", icon: "◔" },
    ...(isSuper ? [{ href: "/console/settings", label: "Settings", icon: "⚙" }] : []),
  ];
  return (
    <div className="flex min-h-screen">
      <Sidebar items={items} user={user} roleLabel={isSuper ? "Super Admin" : `College Admin · ${college?.name ?? ""}`} />
      <div className="min-w-0 flex-1">
        <MobileNav items={items} />
        <main className="mx-auto max-w-7xl px-5 py-8 md:px-10 md:py-10">{children}</main>
      </div>
    </div>
  );
}
