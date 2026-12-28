import Link from "next/link";
import type { ReactNode } from "react";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export function PageHeader({ kicker, title, subtitle, actions }: { kicker?: ReactNode; title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div>
        {kicker && <div className="kicker mb-2">{kicker}</div>}
        <h1 className="font-display text-3xl font-semibold tracking-tight text-ink-900 md:text-[34px]">{title}</h1>
        {subtitle && <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ children, className, title, action, pad = true }: { children: ReactNode; className?: string; title?: ReactNode; action?: ReactNode; pad?: boolean }) {
  return (
    <section className={cx("card", className)}>
      {(title || action) && (
        <header className="flex items-center justify-between gap-3 border-b border-ink-100 px-5 py-4">
          <h2 className="text-sm font-semibold text-ink-800">{title}</h2>
          {action}
        </header>
      )}
      <div className={pad ? "p-5" : ""}>{children}</div>
    </section>
  );
}

export function Stat({ label, value, hint, tone = "brand" }: { label: string; value: ReactNode; hint?: ReactNode; tone?: "brand" | "mint" | "amber" | "rose" | "ink" }) {
  const dot = { brand: "bg-brand-500", mint: "bg-mint-500", amber: "bg-amber-500", rose: "bg-rose-500", ink: "bg-ink-500" }[tone];
  return (
    <div className="card p-5">
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-500">
        <span className={cx("h-1.5 w-1.5 rounded-full", dot)} />
        {label}
      </div>
      <div className="mt-3 font-display text-3xl font-semibold tabular-nums tracking-tight text-ink-900">{value}</div>
      {hint && <div className="mt-1 text-xs text-ink-500">{hint}</div>}
    </div>
  );
}

const BADGE = {
  gray: "bg-ink-100 text-ink-600 ring-ink-200",
  brand: "bg-brand-50 text-brand-700 ring-brand-200",
  green: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  amber: "bg-amber-50 text-amber-700 ring-amber-200",
  red: "bg-rose-50 text-rose-700 ring-rose-200",
  dark: "bg-ink-900 text-white ring-ink-900",
};
export function Badge({ children, tone = "gray", className }: { children: ReactNode; tone?: keyof typeof BADGE; className?: string }) {
  return <span className={cx("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset", BADGE[tone], className)}>{children}</span>;
}

export function Empty({ title, body, action }: { title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-ink-200 bg-white/60 px-6 py-14 text-center">
      <div className="mb-3 h-10 w-10 rounded-full bg-brand-50 ring-8 ring-brand-50/50" />
      <div className="font-semibold text-ink-800">{title}</div>
      {body && <p className="mt-1 max-w-md text-sm text-ink-500">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** Labels and what they say; an empty one shows a dash. */
export function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[8.5rem_1fr] gap-x-4 gap-y-3 text-sm">
      {rows.map(([label, value]) => <div key={label} className="contents"><dt className="text-ink-500">{label}</dt><dd className="min-w-0 break-words font-medium text-ink-900">{value || "—"}</dd></div>)}
    </dl>
  );
}

/** The page asked for in the address, whatever was typed there. */
export const pageOf = (page: unknown) => Math.min(Math.max(1, Math.floor(Number(page)) || 1), 10_000);
export function Pager({ page, total, size, link }: { page: number; total: number; size: number; link: (page: number) => string }) {
  if (total <= size) return null;
  return (
    <nav aria-label="Pages" className="mt-4 flex items-center justify-between text-sm">
      <span className="text-ink-500">Page {page} of {Math.ceil(total / size)}</span>
      <span className="flex gap-2">
        {page > 1 && <Link className="btn-outline btn-sm" href={link(page - 1)}>Previous</Link>}
        {page * size < total && <Link className="btn-outline btn-sm" href={link(page + 1)}>Next</Link>}
      </span>
    </nav>
  );
}

export function Search({ q, placeholder, tab }: { q: string; placeholder: string; tab?: string }) {
  return (
    <form role="search" className="mb-6 flex gap-2">
      {tab && <input type="hidden" name="tab" value={tab} />}
      <input key={q} name="q" type="search" aria-label="Search" defaultValue={q} className="input min-w-0 max-w-md flex-1" placeholder={placeholder} maxLength={120} />
      <button className="btn-dark">Search</button>
    </form>
  );
}

/** The shape of a page with a list, while it loads. */
export function ListLoading() {
  return (
    <div role="status" className="motion-safe:animate-pulse">
      <span className="sr-only">Loading…</span>
      <div className="h-9 w-56 rounded-lg bg-ink-100" />
      <div className="mt-3 h-4 w-80 max-w-full rounded bg-ink-100" />
      <div className="card mt-8 space-y-5 p-5">{Array.from({ length: 6 }, (_, i) => <div key={i} className="h-5 rounded bg-ink-100" />)}</div>
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-ink-400">{hint}</span>}
    </label>
  );
}

export function Bar({ value, tone = "brand" }: { value: number; tone?: "brand" | "mint" | "amber" | "rose" }) {
  const c = { brand: "bg-brand-500", mint: "bg-mint-500", amber: "bg-amber-500", rose: "bg-rose-500" }[tone];
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-ink-100">
      <div className={cx("h-full rounded-full", c)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

export function Tabs({ items, active }: { items: { href: string; label: string }[]; active: string }) {
  return (
    <div className="mb-6 flex gap-1 overflow-x-auto rounded-xl border border-ink-100 bg-white p-1 shadow-card">
      {items.map((t) => (
        <Link key={t.href} href={t.href} className={cx("whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-medium transition", active === t.label ? "bg-ink-900 text-white" : "text-ink-600 hover:bg-ink-50")}>
          {t.label}
        </Link>
      ))}
    </div>
  );
}

export function fmtDate(d: Date | string | null | undefined, withTime = true) {
  if (!d) return "—";
  const dt = typeof d === "string" ? new Date(d) : d;
  return dt.toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}), timeZone: "Asia/Kolkata" });
}

export function statusTone(s: string): keyof typeof BADGE {
  return ({ IN_PROGRESS: "brand", SUBMITTED: "green", AUTO_SUBMITTED: "amber", TERMINATED: "red", INVALIDATED: "red", open: "green", upcoming: "brand", closed: "gray", HIGH: "red", MEDIUM: "amber", LOW: "gray", INFO: "gray" } as Record<string, keyof typeof BADGE>)[s] ?? "gray";
}

export const peopleTone = (s: "joining" | "active" | "notice" | "left") => ({ joining: "brand", active: "green", notice: "amber", left: "gray" } as const)[s];

export function integrityTone(n: number): "green" | "amber" | "red" {
  return n >= 80 ? "green" : n >= 55 ? "amber" : "red";
}
