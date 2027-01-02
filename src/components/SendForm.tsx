"use client";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useReadOnly } from "./ReadOnly";

const MAX_BYTES = 5 * 1024 * 1024, MOST = 5; // the server checks again
// Not randomUUID: a browser has that only over https.
const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

/** Something said to a desk, or by it, with its files. `to`: where questions are, by their id. */
export default function SendForm({ to, label, children }: { to: string; label: string; children: ReactNode }) {
  const router = useRouter(), looks = useReadOnly();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // The same until it has arrived, so that sending again after a lost answer doesn't ask twice.
  const key = useRef<string | null>(null), sending = useRef(false);
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (sending.current) return;
    const form = e.currentTarget, body = new FormData(form), files = body.getAll("file").filter((x): x is File => x instanceof File && x.size > 0);
    if (files.length > MOST) return setError(`Add up to ${MOST} files at a time.`);
    const big = files.find((x) => x.size > MAX_BYTES);
    if (big) return setError(`${big.name} is too large. The limit is 5 MB.`);
    body.set("formKey", (key.current ??= newKey()));
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/questions", { method: "POST", body }), said = (await r.json().catch(() => ({}))) as { id?: string; error?: string };
      if (r.ok && said.id) {
        key.current = null;
        form.reset();
        router.push(`${to}/${said.id}?saved=1`);
        router.refresh();
      } else {
        setError(said.error ?? "It wasn’t sent. Try again.");
        if (r.status === 409) router.refresh(); // shows what was added; what they wrote stays, and can be sent then
      }
    } catch {
      setError("It wasn’t sent. Check your connection and try again.");
    }
    sending.current = false;
    setBusy(false);
  }
  return !looks && (
    <form onSubmit={send}>
      {children}
      <div className="mt-5 space-y-3">
        <button className="btn-primary" disabled={busy}>{busy ? "Sending…" : label}</button>
        {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      </div>
    </form>
  );
}
