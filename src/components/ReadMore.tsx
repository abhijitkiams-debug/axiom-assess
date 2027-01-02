"use client";
import { useState } from "react";
import { cx } from "./ui";

/** A long text, closed at first. On paper it is always whole. */
export default function ReadMore({ text, of }: { text: string; of: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 320 || text.split("\n").length > 5;
  return (
    <div>
      <p className={cx("max-w-prose whitespace-pre-line break-words leading-relaxed text-ink-700", long && !open && "line-clamp-4 print:line-clamp-none")}>{text}</p>
      {long && <button type="button" aria-expanded={open} className="no-print mt-1 rounded text-sm font-semibold text-brand-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400" onClick={() => setOpen(!open)}>{open ? "Read less" : "Read more"}<span className="sr-only"> of {of}</span></button>}
    </div>
  );
}
