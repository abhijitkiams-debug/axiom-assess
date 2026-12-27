import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { Logo } from "@/components/Logo";

export default async function CandidateLayout({ children }: { children: React.ReactNode }) {
  const u = await requireRole("CANDIDATE");
  const me = await prisma.user.findUnique({ where: { id: u.id }, include: { college: { select: { name: true } }, employee: { select: { id: true } } } });
  return (
    <div className="min-h-screen">
      <header className="no-print sticky top-0 z-30 border-b border-ink-100 bg-white/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3">
          <Link href="/me"><Logo /></Link>
          <div className="flex items-center gap-4">
            <div className="hidden text-right sm:block">
              <div className="text-sm font-semibold">{u.name}</div>
              <div className="text-xs text-ink-400">{me?.college && <>{me.college.name} · {me.department ?? ""} {me.batch ?? ""}</>}</div>
            </div>
            {me?.employee && <Link href="/my" className="text-xs text-ink-500 hover:text-ink-800">My record</Link>}
            <Link href="/me/profile" className="text-xs text-ink-500 hover:text-ink-800">Profile</Link>
            <a href="/account/password" className="hidden text-xs text-ink-500 hover:text-ink-800 sm:block">Password</a>
            <form action="/api/auth/logout" method="post"><button className="btn-outline btn-sm">Sign out</button></form>
          </div>
        </div>
      </header>
      {children}
    </div>
  );
}
