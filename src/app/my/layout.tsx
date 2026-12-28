import Link from "next/link";
import { Logo } from "@/components/Logo";
import MyNav from "@/components/MyNav";
import { prisma } from "@/lib/db";
import { waitingFor } from "@/lib/leave/requests";
import { myTasks } from "@/lib/offers/joining";
import { requireEmployee } from "@/lib/people/guard";
import { homeFor } from "@/lib/session";

export const metadata = { title: "My record" };

export default async function MyLayout({ children }: { children: React.ReactNode }) {
  const { user, viewer } = await requireEmployee();
  const [tasks, leave, waiting] = await Promise.all([myTasks(viewer), prisma.leavePolicy.count({ where: { startsOn: { not: null } } }), waitingFor(viewer)]);
  const open = tasks.filter((t) => !t.done).length;
  const items = [
    { href: "/my", label: "My record" },
    ...(leave ? [{ href: "/my/leave", label: "My leave" }] : []),
    ...(waiting.length || (leave && viewer.reports.length) ? [{ href: "/my/approvals", label: waiting.length ? `Approvals (${waiting.length})` : "Approvals" }] : []),
    ...(leave && viewer.employed ? [{ href: "/my/calendar", label: "Calendar" }] : []),
    ...(tasks.length ? [{ href: "/my/tasks", label: open ? `My tasks (${open})` : "My tasks" }] : []),
    ...(viewer.reports.length ?[{ href: "/my/team", label: "My team" }] : []),
    ...(viewer.employed ? [{ href: "/my/directory", label: "Directory" }, { href: "/my/refer", label: "Refer someone" }] : []),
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
