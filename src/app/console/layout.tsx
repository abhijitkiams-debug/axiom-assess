import { ReadOnlyPages } from "@/components/ReadOnly";
import Sidebar, { MobileNav } from "@/components/Sidebar";
import { countToSend } from "@/lib/agent/list";
import { mayAgent } from "@/lib/agent/setup";
import { fixesFor } from "@/lib/attendance/fixes";
import { swapsFor } from "@/lib/attendance/rosters";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { waitingFor as leaveWaiting } from "@/lib/leave/requests";
import { resignationsWaiting } from "@/lib/exit/exits";
import { letterAsks } from "@/lib/exit/requests";
import { toAnswer } from "@/lib/interview-times/mine";
import { menuFor } from "@/lib/menu";
import { waitingFor } from "@/lib/offers/access";
import { viewerFor } from "@/lib/people/access";
import { CONSOLE_ROLES, interviews, isHiringAdmin, isSuperAdmin } from "@/lib/access";

export default async function ConsoleLayout({ children }: { children: React.ReactNode }) {
  const user = await requireRole(...CONSOLE_ROLES, "RECRUITER", "STAFF"); // each page asks for itself who may open it
  const college = user.collegeId ? await prisma.college.findUnique({ where: { id: user.collegeId }, select: { name: true } }) : null;
  // HR, or a company-made role, has employee pages only once Company Admin says whose.
  const grant = user.role === "HR" || user.role === "STAFF" ? await prisma.employeeAccess.findUnique({ where: { userId: user.id }, select: { everyone: true } }) : null;
  const employees = isSuperAdmin(user) || !!grant;
  const viewer = employees && isHiringAdmin(user) ? await viewerFor(user) : null; // the counts are of what they answer, and a company-made role answers none of it
  const [offers, leave, exits, corrections, swaps, letters] = viewer ? await Promise.all([waitingFor(viewer), leaveWaiting(viewer), resignationsWaiting(viewer), fixesFor(viewer), swapsFor(viewer), letterAsks(viewer)]) : [0, [], 0, [], [], []];
  const linked = (await prisma.employee.count({ where: { userId: user.id } })) > 0;
  const calendarLink = interviews(user);
  const menu = menuFor({
    role: user.role, staff: user.staff, employees, allPeople: isSuperAdmin(user) || !!grant?.everyone, linked, agent: (await mayAgent(user)) !== "no",
    counts: { toSend: await countToSend(user.id),interviews: calendarLink ? await toAnswer(user.id) : 0, offers, exits, leave: leave.length, attendance: corrections.length + swaps.length, letters: letters.length },
  });
  const roleLabel = {
    SUPER_ADMIN: "Company Admin",
    HR: "HR",
    COLLEGE_ADMIN: `Organisation Admin · ${college?.name ?? ""}`,
    INTERVIEWER: "Interviewer",
    VIEWER: "Viewer",
    RECRUITER: "Recruiter",
    STAFF: user.staff?.role ?? "",
    CANDIDATE: "",
    EMPLOYEE: "",
  }[user.role];
  // Only what the menu shows goes to the browser.
  const me = { name: user.name, email: user.email, loginId: user.loginId };
  return (
    <div className="flex min-h-screen">
      <Sidebar menu={menu} user={me} roleLabel={roleLabel} calendarLink={calendarLink} />
      <div className="min-w-0 flex-1">
        <MobileNav menu={menu} user={me} calendarLink={calendarLink} />
        <main className="mx-auto max-w-7xl px-5 py-8 md:px-10 md:py-10"><ReadOnlyPages staff={user.role === "STAFF" ? { levels: user.staff?.levels ?? {}, ticks: user.staff?.ticks ?? [] } : null}>{children}</ReadOnlyPages></main>
      </div>
    </div>
  );
}
