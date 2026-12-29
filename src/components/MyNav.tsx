"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "./ui";

export default function MyNav({ items }: { items: { href: string; label: string }[] }) {
  const path = usePathname(), LOCATED = "/my/attendance";
  return (
    <nav aria-label="Your pages" className="flex gap-1 overflow-x-auto">
      {items.map((i) => {
        // To and from the attendance page the browser loads afresh: location is allowed there and nowhere else.
        const A = i.href === LOCATED || path === LOCATED ? "a" : Link;
        return <A key={i.href} href={i.href} aria-current={path === i.href ? "page" : undefined} className={cx("whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition", path === i.href ? "bg-ink-900 text-white" : "text-ink-600 hover:bg-ink-50")}>{i.label}</A>;
      })}
    </nav>
  );
}
