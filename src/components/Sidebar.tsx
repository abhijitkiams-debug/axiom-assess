"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "./Logo";

export interface NavItem {
  href: string;
  label: string;
  icon: string; // a single glyph keeps the bundle light
}

export default function Sidebar({ items, user, roleLabel, calendarLink }: { items: NavItem[]; user: { name: string; email: string | null; loginId?: string | null }; roleLabel: string; calendarLink?: boolean }) {
  const path = usePathname();
  const isActive = (href: string) => (href === "/console" || href === "/me" ? path === href : path.startsWith(href));
  return (
    <aside className="no-print sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-ink-900 text-ink-200 lg:flex">
      <div className="px-6 py-6"><Link href={items[0]?.href ?? "/"}><Logo light /></Link></div>
      <div className="mx-4 mb-4 rounded-xl bg-ink-800/80 px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-brand-300">{roleLabel}</div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3">
        {items.map((it) => (
          <Link
            key={it.href}
            href={it.href}
            className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${isActive(it.href) ? "bg-white/10 font-semibold text-white" : "text-ink-300 hover:bg-white/5 hover:text-white"}`}
          >
            <span className="w-4 text-center text-xs opacity-80" aria-hidden>{it.icon}</span>
            {it.label}
          </Link>
        ))}
      </nav>
      <div className="border-t border-white/10 p-4">
        <div className="truncate text-sm font-semibold text-white">{user.name}</div>
        <div className="truncate text-xs text-ink-400">{user.email ?? user.loginId ?? ""}</div>
        <a href="/account/password" className="mt-2 block text-xs text-ink-400 hover:text-white">Change password</a>
        {calendarLink && <a href="/account/calendar" className="mt-1 block text-xs text-ink-400 hover:text-white">Google Calendar</a>}
        <form action="/api/auth/logout" method="post" className="mt-3">
          <button className="w-full rounded-lg border border-white/10 px-3 py-1.5 text-xs font-medium text-ink-300 hover:bg-white/5 hover:text-white">Sign out</button>
        </form>
      </div>
    </aside>
  );
}

export function MobileNav({ items }: { items: NavItem[] }) {
  const path = usePathname();
  return (
    <div className="no-print sticky top-0 z-30 flex items-center gap-3 overflow-x-auto border-b border-ink-100 bg-white/90 px-4 py-3 backdrop-blur lg:hidden">
      <Logo />
      {items.map((it) => (
        <Link key={it.href} href={it.href} className={`whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium ${path === it.href ? "bg-ink-900 text-white" : "text-ink-600"}`}>
          {it.label}
        </Link>
      ))}
      <form action="/api/auth/logout" method="post"><button className="whitespace-nowrap text-xs text-ink-500">Sign out</button></form>
    </div>
  );
}
