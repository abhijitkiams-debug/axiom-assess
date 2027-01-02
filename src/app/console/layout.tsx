import Frame from "@/components/frame/Frame";
import { ReadOnlyPages } from "@/components/ReadOnly";
import { CONSOLE_ROLES } from "@/lib/access";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { frameFor } from "@/lib/frame";

export default async function ConsoleLayout({ children }: { children: React.ReactNode }) {
  const user = await requireRole(...CONSOLE_ROLES, "RECRUITER", "STAFF"); // each page asks for itself who may open it
  const [college, f] = await Promise.all([user.collegeId ? prisma.college.findUnique({ where: { id: user.collegeId }, select: { name: true } }) : null, frameFor(user, "hr")]);
  const role = {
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
  return <Frame f={f} role={role} wide><ReadOnlyPages staff={user.role === "STAFF" ? { levels: user.staff?.levels ?? {}, ticks: user.staff?.ticks ?? [] } : null}>{children}</ReadOnlyPages></Frame>;
}
