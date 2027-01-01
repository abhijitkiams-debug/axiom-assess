"use client";
import { useState, useTransition } from "react";
import { showNumbers } from "@/app/console/mandate-actions";

/** PAN and Aadhaar's last four, opened by HR when they need them. Each opening is written down. */
export default function PaperNumbers({ id }: { id: string }) {
  const [said, setSaid] = useState<string>(), [pending, start] = useTransition();
  return said !== undefined ? <span role="status">{said}</span> : (
    <button type="button" className="btn-outline btn-sm" disabled={pending} onClick={() => start(async () => {
      const r = await showNumbers(id), n = r?.data as { pan: string | null; aadhaar: string | null } | undefined;
      setSaid(r?.error ?? `PAN: ${n?.pan ?? "none yet"}. Aadhaar ends in: ${n?.aadhaar ?? "none yet"}.`);
    })}>{pending ? "Opening…" : "Show PAN and last four"}</button>
  );
}
