"use client";
import { useState } from "react";

/** test-link: copies a URL; if the clipboard is blocked, shows the link to copy by hand. */
export default function CopyLink({ url, label = "Copy link", copied = "Link copied" }: { url: string; label?: string; copied?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "manual">("idle");
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setState("copied"); setTimeout(() => setState("idle"), 2000); } catch { setState("manual"); }
  };
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <button type="button" className="btn-outline btn-sm" onClick={copy}>{state === "copied" ? copied : label}</button>
      <span className="sr-only" aria-live="polite">{state === "copied" ? copied : ""}</span>
      {state === "manual" && <input className="input w-72 font-mono text-xs" readOnly value={url} aria-label={label} autoFocus onFocus={(e) => e.currentTarget.select()} />}
    </span>
  );
}
