"use client";
import { useState } from "react";

/** test-link: copies a URL; if the clipboard is blocked, shows the link to copy by hand. */
/** `of`: what it is a link to, for a screen reader, where a page has several. `done`: once it is copied. */
export default function CopyLink({ url, label = "Copy link", copied = "Link copied", of, done }: { url: string; label?: string; copied?: string; of?: string; done?: () => void }) {
  const [state, setState] = useState<"idle" | "copied" | "manual">("idle");
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); done?.(); setState("copied"); setTimeout(() => setState("idle"), 2000); } catch { setState("manual"); }
  };
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <button type="button" className="btn-outline btn-sm" onClick={copy}>{state === "copied" ? copied : label}{of && <span className="sr-only">: {of}</span>}</button>
      <span className="sr-only" aria-live="polite">{state === "copied" ? copied : ""}</span>
      {state === "manual" && <textarea className="input w-72 max-w-full font-mono text-xs" rows={url.split("\n").length} readOnly value={url} aria-label={label} autoFocus onFocus={(e) => e.currentTarget.select()} onCopy={() => done && setTimeout(done)} />}
    </span>
  );
}
