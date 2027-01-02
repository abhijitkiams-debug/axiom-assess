"use client";
import { ChevronDown, Plus } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import type { FrameFor } from "@/lib/frame";
import { tabsAt } from "@/lib/lit";
import Face from "../Face";
import { cx } from "../ui";
import Go from "./Go";
import { PhoneBar, SideMenu } from "./Menu";
import Search from "./Search";

const ROW = "flex min-h-11 w-full items-center rounded-lg px-3 text-left text-sm text-ink-800 transition hover:bg-ink-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400";

/** A button that opens a short list under it. Escape, a press elsewhere or going somewhere closes it. */
function Drop({ button, className, children }: { button: ReactNode; className: string; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null), path = usePathname();
  const close = () => { if (ref.current) ref.current.open = false; };
  useEffect(close, [path]);
  useEffect(() => {
    const away = (e: Event) => { if (!ref.current?.contains(e.target as Node)) close(); };
    document.addEventListener("pointerdown", away); document.addEventListener("focusin", away);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("focusin", away); };
  }, []);
  return (
    <details ref={ref} className="relative shrink-0" onKeyDown={(e) => { if (e.key === "Escape" && ref.current?.open) { close(); ref.current.querySelector("summary")?.focus(); } }}>
      <summary className={cx("cursor-pointer list-none [&::-webkit-details-marker]:hidden", className)}>{button}</summary>
      <div className="absolute right-0 top-full z-40 mt-2 w-60 rounded-xl border border-ink-200 bg-white p-2 shadow-card" onClick={(e) => (e.target as Element).closest("a") && close()}>{children}</div>
    </details>
  );
}

/** One frame for both sides: the menu, and a bar with search, New and the person (easy-to-use FR-1 to FR-4, FR-11). */
export default function Frame({ f, role, wide, children }: { f: FrameFor; role: string; wide?: boolean; children: ReactNode }) {
  const path = usePathname(), tabs = tabsAt(path, f.tabs);
  return (
    <div className="flex min-h-screen">
      <a href="#page" className="sr-only z-50 rounded-lg bg-white px-4 py-3 text-sm font-semibold text-ink-900 focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Skip the menu</a>
      <SideMenu menu={f.menu} waiting={f.waiting} />
      <div className="min-w-0 flex-1">
        <header className="no-print sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-ink-100 bg-white px-4 sm:gap-3 md:px-10">
          <Search pages={f.pages} />
          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            {f.make.length > 0 && (
              <Drop className="btn-primary min-h-11 px-3 lg:min-h-10" button={<><Plus aria-hidden className="h-4 w-4" />New</>}>
                <ul>{f.make.map((m) => <li key={m.href}><Go href={m.href} className={ROW}>{m.label}</Go></li>)}</ul>
              </Drop>
            )}
            <Drop className="flex min-h-11 items-center gap-2 rounded-xl px-1 text-left transition hover:bg-ink-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 sm:px-2"
              button={<><Face id={f.me.id ?? ""} name={f.me.name} photo={f.me.photo} /><span className="sr-only max-w-40 truncate text-sm font-medium text-ink-800 md:not-sr-only">{f.me.name}</span><ChevronDown aria-hidden className="hidden h-4 w-4 text-ink-500 sm:block" /></>}>
              <div className="border-b border-ink-100 px-3 pb-3 pt-1 text-sm">
                <p className="break-words font-semibold text-ink-900">{f.me.name}</p>
                {f.me.sign && <p className="break-all text-ink-600">{f.me.sign}</p>}
                {role && <p className="break-words text-ink-600">{role}</p>}
              </div>
              <ul className="pt-2">
                {[...(wide ? [] : [{ href: "/my", label: "My profile" }]), ...(f.other ? [f.other] : []), { href: "/account/password", label: "Change password" }, ...(f.calendar ? [{ href: "/account/calendar", label: "Google Calendar" }] : [])].map((l) => <li key={l.href}><Go href={l.href} className={ROW}>{l.label}</Go></li>)}
                <li><form action="/api/auth/logout" method="post"><button className={ROW}>Sign out</button></form></li>
              </ul>
            </Drop>
          </div>
        </header>
        {/* Room at the foot for the bar of a phone. */}
        <main id="page" tabIndex={-1} className={cx("mx-auto px-5 pb-28 pt-8 focus:outline-none md:px-10 md:pt-10 lg:pb-10 print:pb-0", wide ? "max-w-7xl" : "max-w-5xl")}>
          {tabs.length > 0 && (
            <nav aria-label="Beside this page" className="no-print mb-8 flex gap-1 overflow-x-auto border-b border-ink-200">
              {tabs.map((t) => <Go key={t.href} href={t.href} aria-current={t.href === path ? "page" : undefined} className={cx("-mb-px flex min-h-11 items-center whitespace-nowrap border-b-2 px-3 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-400", t.href === path ? "border-brand-600 text-brand-700" : "border-transparent text-ink-600 hover:text-ink-900")}>{t.label}</Go>)}
            </nav>
          )}
          {children}
        </main>
      </div>
      <PhoneBar menu={f.menu} waiting={f.waiting} />
    </div>
  );
}
