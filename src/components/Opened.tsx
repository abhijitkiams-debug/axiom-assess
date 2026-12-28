"use client";
import { useEffect, useRef, type ReactNode } from "react";

/** A form that a link further down the page opened: the keyboard and the view go to it. Give it a `key` per form. */
export default function Opened({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return <div ref={ref} tabIndex={-1} className="scroll-mt-20 focus:outline-none">{children}</div>;
}
