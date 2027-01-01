import Sidebar, { MobileNav } from "@/components/Sidebar";
import { countToSend } from "@/lib/agent/list";
import { mayAgent } from "@/lib/agent/setup";
import { fixesFor } from "@/lib/attendance/fixes";
import { swapsFor } from "@/lib/attendance/rosters";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { waitingFor as leaveWaiting } from "@/lib/leave/requests";
import { fieldOn } from "@/lib/field/reach";
import { resignationsWaiting } from "@/lib/exit/exits";
import { letterAsks } from "@/lib/exit/requests";
import { toAnswer } from "@/lib/interview-times/mine";
import { menuFor } from "@/lib/menu";
import { waitingFor } from "@/lib/offers/access";
import { viewerFor } from "@/lib/people/access";
import { CONSOLE_ROLES, isHiringAdmin, isSuperAdmin } from "@/lib/access";

export default async function ConsoleLayout({ children }: { children: React.ReactNode }) {
  const user = await requireRole(...CONSOLE_ROLES, "RECRUITER"); // each page asks for itself who may open it
  const college = user.collegeId ? await prisma.college.findUnique({ where: { id: user.collegeId }, select: { name: true } }) : null;
  // HR has employee pages only once Company Admin gives access.
  const employees = isSuperAdmin(user) || (user.role === "HR" && (await prisma.employeeAccess.count({ where: { userId: user.id } })) > 0);
  const viewer = employees ? await viewerFor(user) : null;
  const [offers, leave, exits, corrections, swaps, letters] = viewer ? await Promise.all([waitingFor(viewer), leaveWaiting(viewer), resignationsWaiting(viewer), fixesFor(viewer), swapsFor(viewer), letterAsks(viewer)]) : [0, [], 0, [], [], []];
  const linked = (await prisma.employee.count({ where: { userId: user.id } })) > 0;
  const calendarLink = isHiringAdmin(user) || user.role === "INTERVIEWER";
  const menu = menuFor({
    role: user.role, employees, allPeople: viewer?.scope === "all", linked, mandates: await fieldOn(), agent: (await mayAgent(user)) !== "no",
    counts: { toSend: await countToSend(user.id),interviews: calendarLink ? await toAnswer(user.id) : 0, offers, exits, leave: leave.length, attendance: corrections.length + swaps.length, letters: letters.length },
  });
  const roleLabel = {
    SUPER_ADMIN: "Company Admin",
    HR: "HR",
    COLLEGE_ADMIN: `College Admin · ${college?.name ?? ""}`,
    INTERVIEWER: "Interviewer",
    VIEWER: "Viewer",
    RECRUITER: "Recruiter",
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
        <main className="mx-auto max-w-7xl px-5 py-8 md:px-10 md:py-10">{children}</main>
      </div>
    </div>
  );
}
