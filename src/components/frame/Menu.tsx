"use client";
import { ChevronRight, Menu as MenuIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { barOf, litBy, sectioned, type Entry, type Section } from "@/lib/lit";
import Icon from "../Icon";
import { Logo } from "../Logo";
import { cx } from "../ui";
import Go from "./Go";

type Props = { menu: Section[]; waiting: number };
const KEY = "menu-open";
const RING = "focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400";
const isInbox = (e: Entry) => e.href.endsWith("/inbox");

const Count = ({ n, className }: { n: number; className: string }) => <span className={cx("rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums", className)}>{n.toLocaleString("en-IN")}<span className="sr-only"> waiting</span></span>;

/** On a computer. The section you are in is open; the others stay as you left them on this device (hr-home FR-A2). */
export function SideMenu({ menu, waiting }: Props) {
  const path = usePathname(), lit = litBy(path, menu.flatMap((s) => s.items)), here = menu.find((s) => s.items.some((i) => i.href === lit?.href))?.name ?? null;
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
  const link = (e: Entry) => (
    <Go key={e.href} href={e.href} aria-current={path === e.href ? "page" : undefined} className={cx("flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition", RING, e.href === lit?.href ? "bg-white/10 font-semibold text-white" : "text-ink-300 hover:bg-white/5 hover:text-white")}>
      {e.icon && <Icon name={e.icon} className="h-4 w-4 shrink-0" />}{e.label}{isInbox(e) && waiting > 0 && <Count n={waiting} className="ml-auto bg-brand-600 text-white" />}
    </Go>
  );
  const plain = !sectioned(menu), foot = menu.find((s) => s.name === "");
  return (
    <aside className="no-print sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-ink-900 lg:flex">
      <div className="flex h-16 shrink-0 items-center px-6"><Go href={menu[0]?.items[0]?.href ?? "/"} className={cx("rounded-lg", RING)}><Logo light /></Go></div>
      <nav aria-label="Main" className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-0.5 overflow-y-auto px-3 pb-3 pt-2">
          {menu.filter((s) => s !== foot).map((s, i) => {
            if (!s.name || plain) return s.items.map(link);
            const open = s.name === here ? !shut : left.includes(s.name);
            return (
              <div key={s.name} className="pt-1">
                <button type="button" aria-expanded={open} aria-controls={`menu-${i}`} onClick={() => toggle(s.name!)} className={cx("flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium text-ink-200 transition hover:bg-white/5 hover:text-white", RING)}>
                  <ChevronRight aria-hidden className={cx("h-4 w-4 shrink-0 transition motion-reduce:transition-none", open && "rotate-90")} />{s.name}
                </button>
                <div id={`menu-${i}`} hidden={!open} className="space-y-0.5 pl-3">{s.items.map(link)}</div>
              </div>
            );
          })}
        </div>
        {foot && <div className="border-t border-white/10 p-3">{foot.items.map(link)}</div>}
      </nav>
    </aside>
  );
}

/** On a phone: what is used most, always within reach, and the whole menu one press away (FR-11). */
export function PhoneBar({ menu, waiting }: Props) {
  const path = usePathname(), ref = useRef<HTMLDialogElement>(null), bar = barOf(menu), lit = litBy(path, bar), all = menu.flatMap((s) => s.items), here = litBy(path, all);
  useEffect(() => ref.current?.close(), [path]);
  useEffect(() => {
    // Turned sideways, a tablet shows the other menu: an open dialog would be hidden and still hold the page.
    const wide = matchMedia("(min-width: 1024px)"), close = () => ref.current?.close();
    wide.addEventListener("change", close);
    return () => wide.removeEventListener("change", close);
  }, []);
  const slot = (on: boolean) => cx("relative flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-xs font-medium", RING, "focus-visible:ring-inset", on ? "text-brand-700" : "text-ink-600");
  return (
    <div className="no-print lg:hidden">
      <nav aria-label="Quick" className="fixed inset-x-0 bottom-0 z-30 flex border-t border-ink-200 bg-white">
        {bar.map((e) => (
          <Go key={e.href} href={e.href} aria-current={e.href === lit?.href ? "page" : undefined} className={slot(e.href === lit?.href)}>
            <span className="relative">{e.icon && <Icon name={e.icon} />}{isInbox(e) && waiting > 0 && <Count n={waiting} className="absolute -top-2 left-3 bg-brand-600 text-white" />}</span>{e.label}
          </Go>
        ))}
        <button type="button" aria-haspopup="dialog" onClick={() => ref.current?.showModal()} className={slot(!lit)}><MenuIcon aria-hidden className="h-5 w-5" strokeWidth={1.75} />More</button>
      </nav>
      <dialog ref={ref} aria-label="Menu" className="m-0 ml-auto h-dvh max-h-none w-full max-w-sm overflow-y-auto bg-white p-0 text-ink-900 backdrop:bg-ink-950/60">
        <div className="sticky top-0 flex items-center justify-between border-b border-ink-100 bg-white px-4 py-2.5"><Logo /><button type="button" onClick={() => ref.current?.close()} className="btn-outline btn-sm min-h-11">Close</button></div>
        <nav aria-label="Main" className="space-y-4 p-4">
          {menu.map((s) => (
            <div key={s.name ?? "top"}>
              {s.name && sectioned(menu) && <p className="px-3 pb-1 text-sm font-semibold text-ink-500">{s.name}</p>}
              <ul>
                {s.items.map((e) => (
                  <li key={e.href}>
                    {/* The page you are on doesn't load again, so nothing else would close the menu. */}
                    <Go href={e.href} onClick={() => path === e.href && ref.current?.close()} aria-current={path === e.href ? "page" : undefined} className={cx("flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm", RING, e.href === here?.href ? "bg-brand-50 font-semibold text-brand-700" : "text-ink-700 hover:bg-ink-50")}>
                      {e.icon && <Icon name={e.icon} />}{e.label}{isInbox(e) && waiting > 0 && <Count n={waiting} className="ml-auto bg-brand-600 text-white" />}
                    </Go>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </dialog>
    </div>
  );
}
