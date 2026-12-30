"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { isHere, sectioned, type MenuItem, type MenuSection } from "@/lib/menu";
import { Logo } from "./Logo";
import { cx } from "./ui";

type Props = { menu: MenuSection[]; user: { name: string; email: string | null; loginId?: string | null }; calendarLink?: boolean };
const KEY = "menu-open";
const RING = "focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400";

const Count = ({ n, waits, light }: { n: number; waits: string; light?: boolean }) => (
  <span className={cx("ml-auto rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums", light ? "bg-white/15 text-white" : "bg-ink-100 text-ink-700")}>{n}<span className="sr-only"> {waits}</span></span>
);

/** The section you are in is open. The others stay as you left them on this device (hr-home FR-A2). */
export default function Sidebar({ menu, user, roleLabel, calendarLink }: Props & { roleLabel: string }) {
  const path = usePathname();
  const here = menu.find((s) => s.items.some((i) => isHere(path, i.href)))?.name ?? null;
  const [left, setLeft] = useState<string[]>([]);
  const [shut, setShut] = useState(false); // the one you are in, closed by hand
  useEffect(() => {
    // Read after the first paint: the server can't know it. A browser that refuses storage starts closed.
    try { const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]"); if (Array.isArray(saved)) setLeft(saved.filter((x) => typeof x === "string")); } catch {}
  }, []);
  useEffect(() => setShut(false), [here]);
  const toggle = (name: string) => {
    if (name === here) return setShut(!shut);
    const next = left.includes(name) ? left.filter((x) => x !== name) : [...left, name];
    setLeft(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch {}
  };
  const link = (it: MenuItem) => (
    <Link
      key={it.href}
      href={it.href}
      aria-current={path === it.href ? "page" : undefined}
      className={cx("flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition", RING, isHere(path, it.href) ? "bg-white/10 font-semibold text-white" : "text-ink-300 hover:bg-white/5 hover:text-white")}
    >
      <span className="w-4 text-center text-xs opacity-80" aria-hidden>{it.icon}</span>
      {it.label}
      {it.count && <Count n={it.count} waits={it.waits!} light />}
    </Link>
  );
  return (
    <aside className="no-print sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-ink-900 text-ink-200 lg:flex">
      <div className="px-6 py-6"><Link href={menu[0]?.items[0]?.href ?? "/"}><Logo light /></Link></div>
      <div className="mx-4 mb-4 rounded-xl bg-ink-800/80 px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-brand-300">{roleLabel}</div>
      <nav aria-label="Main" className="flex-1 space-y-0.5 overflow-y-auto px-3 pb-3">
        {menu.map((s, i) => {
          if (!s.name || !sectioned(menu)) return s.items.map(link);
          const open = s.name === here ? !shut : left.includes(s.name), n = s.items.reduce((sum, it) => sum + (it.count ?? 0), 0);
          return (
            <div key={s.name} className="pt-1">
              <button type="button" aria-expanded={open} aria-controls={`menu-${i}`} onClick={() => toggle(s.name!)} className={cx("flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-ink-200 hover:bg-white/5 hover:text-white", RING)}>
                <span aria-hidden className={cx("w-4 text-center transition", open && "rotate-90")}>›</span>
                {s.name}
                {!open && n > 0 && <Count n={n} waits="waiting" light />}
              </button>
              <div id={`menu-${i}`} hidden={!open} className="space-y-0.5">{s.items.map(link)}</div>
            </div>
          );
        })}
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

/** On a phone: one button, and every section already open, so any page is two presses away (AC-A2). */
export function MobileNav({ menu, user, calendarLink }: Props) {
  const path = usePathname(), ref = useRef<HTMLDialogElement>(null);
  const waiting = menu.flatMap((s) => s.items).reduce((n, i) => n + (i.count ?? 0), 0);
  useEffect(() => ref.current?.close(), [path]);
  useEffect(() => {
    // Turned sideways, a tablet shows the other menu: an open dialog would be hidden and still hold the page.
    const wide = matchMedia("(min-width: 1024px)"), close = () => ref.current?.close();
    wide.addEventListener("change", close);
    return () => wide.removeEventListener("change", close);
  }, []);
  return (
    <div className="no-print sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-ink-100 bg-white/90 px-4 py-2.5 backdrop-blur lg:hidden">
      <Logo />
      <button type="button" aria-haspopup="dialog" onClick={() => ref.current?.showModal()} className="btn-outline btn-sm min-h-11">Menu{waiting > 0 && <Count n={waiting} waits="waiting" />}</button>
      <dialog ref={ref} aria-label="Menu" className="m-0 ml-auto h-dvh max-h-none w-full max-w-sm overflow-y-auto bg-white p-0 text-ink-900 backdrop:bg-ink-950/60">
        <div className="sticky top-0 flex items-center justify-between border-b border-ink-100 bg-white px-4 py-2.5">
          <span className="min-w-0 truncate text-sm font-semibold">{user.name}</span>
          <button type="button" onClick={() => ref.current?.close()} className="btn-outline btn-sm min-h-11">Close</button>
        </div>
        <nav aria-label="Main" className="space-y-4 p-4">
          {menu.map((s) => (
            <div key={s.name ?? ""}>
              {s.name && sectioned(menu) && <p className="px-3 pb-1 text-xs font-semibold text-ink-500">{s.name}</p>}
              <ul>
                {s.items.map((it) => (
                  <li key={it.href}>
                    {/* The page you are on doesn't load again, so nothing else would close the menu. */}
                    <Link href={it.href} onClick={() => path === it.href && ref.current?.close()} aria-current={path === it.href ? "page" : undefined} className={cx("flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm", RING, isHere(path, it.href) ? "bg-ink-900 font-semibold text-white" : "text-ink-700 hover:bg-ink-50")}>
                      {it.label}{it.count && <Count n={it.count} waits={it.waits!} light={isHere(path, it.href)} />}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-ink-100 p-4 text-sm">
          <a href="/account/password" className="py-2 text-ink-600 hover:text-ink-900">Change password</a>
          {calendarLink && <a href="/account/calendar" className="py-2 text-ink-600 hover:text-ink-900">Google Calendar</a>}
          <form action="/api/auth/logout" method="post"><button className="btn-outline btn-sm min-h-11">Sign out</button></form>
        </div>
      </dialog>
    </div>
  );
}
