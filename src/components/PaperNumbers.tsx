"use client";
import { useState, useTransition } from "react";
import type { ActionResult } from "@/app/console/actions";

/** PAN and Aadhaar's last four, opened when they are needed. Each opening is written down. */
export default function PaperNumbers({ open }: { open: () => Promise<ActionResult> }) {
  const [said, setSaid] = useState<string>(), [pending, start] = useTransition();
  return said !== undefined ? <span role="status">{said}</span> : (
    <button type="button" className="btn-outline btn-sm" disabled={pending} onClick={() => start(async () => {
      const r = await open(), n = r?.data as { pan: string | null; aadhaar: string | null } | undefined;
      setSaid(r?.error ?? `PAN: ${n?.pan ?? "none yet"}. Aadhaar ends in: ${n?.aadhaar ?? "none yet"}.`);
    })}>{pending ? "Opening…" : "Show PAN and last four"}</button>
  );
}
