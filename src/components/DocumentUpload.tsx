"use client";
import { useState, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";

const MAX_BYTES = 5 * 1024 * 1024; // the server checks again

/** Sends a document as soon as it is chosen, for `ask`: what it answers. `replaces`: the file it takes the place of. */
export default function DocumentUpload({ ask, name, label, replaces, to = "/api/me/documents" }: { ask: string; name: string; label: string; replaces?: string; to?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState("");
  async function send(e: ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    if (file.size > MAX_BYTES) { input.value = ""; return setError("The file is too large. The limit is 5 MB."); }
    setBusy(true);
    setError("");
    setSent("");
    const body = new FormData();
    body.append("ask", ask);
    if (replaces) body.append("replaces", replaces);
    body.append("file", file);
    try {
      const r = await fetch(to, { method: "POST", body });
      if (r.ok) { setSent(`${file.name} sent.`); router.refresh(); } else setError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? "It wasn’t sent. Try again.");
    } catch {
      setError("It wasn’t sent. Check your connection and try again.");
    }
    input.value = ""; // the same file can be chosen again
    setBusy(false);
  }
  return (
    <span className="inline-flex max-w-full flex-col gap-2">
      <label className={`btn-outline btn-sm w-fit cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand-400 ${busy ? "pointer-events-none opacity-60" : ""}`}>
        {busy ? "Sending…" : label}<span className="sr-only"> {name}</span>
        <input type="file" accept=".pdf,.jpg,.jpeg,.png" className="sr-only" onChange={send} disabled={busy} />
      </label>
      <span role="status" className="sr-only">{sent}</span>
      {error && <span role="alert" className="text-sm text-rose-700">{error}</span>}
    </span>
  );
}
