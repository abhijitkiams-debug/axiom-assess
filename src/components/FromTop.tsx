"use client";
import { useEffect, useRef } from "react";

/** The next step of a flow at the same address starts at the top. The first page you open is left alone. */
export default function FromTop({ step }: { step: string }) {
  const was = useRef(step);
  useEffect(() => {
    if (was.current !== step) window.scrollTo(0, 0);
    was.current = step;
  }, [step]);
  return null;
}
