"use client";
import { useState, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import { redraw } from "./redraw";

/** The picture that shows the interview took place. `version` changes with each new one, so the browser shows that and not the last. */
export default function InterviewPicture({ bookingId, version, editable }: { bookingId: string; version: number | null; editable: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ error?: string; ok?: string }>({});
  async function send(e: ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget, file = input.files?.[0];
    if (!file) return;
    setBusy(true); setSaid({});
    try {
      const made = await redraw(file, 1024).catch(() => null);
      if (!made) setSaid({ error: "This file can’t be opened as a picture. Choose a JPEG or PNG." });
      else {
        const body = new FormData();
        body.append("file", made, "interview.jpg");
        const r = await fetch(`/api/interview-proof/${bookingId}`, { method: "POST", body });
        if (r.ok) { setSaid({ ok: "The picture is saved." }); router.refresh(); }
        else setSaid({ error: ((await r.json().catch(() => ({}))) as { error?: string }).error ?? "It wasn’t saved. Try again." });
      }
    } catch {
      setSaid({ error: "It wasn’t saved. Check your connection and try again." });
    }
    input.value = "";
    setBusy(false);
  }
  return (
    <div className="space-y-3">
      {/* eslint-disable-next-line @next/next/no-img-element -- sealed, and never to be kept or resized elsewhere */}
      {version !== null ? <img src={`/api/interview-proof/${bookingId}?v=${version}`} alt="The interview" className="max-h-80 w-full rounded-lg bg-ink-50 object-contain" /> : <p className="text-sm text-ink-500">No picture yet.</p>}
      {editable && (
        <>
          <p className="text-sm text-ink-700">A screenshot of the call, or a photo with the candidate. Tell them you’re taking it. Only you and HR can open it.</p>
          <label className={`btn-outline btn-sm w-fit cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand-400 ${busy ? "pointer-events-none opacity-60" : ""}`}>
            {busy ? "Saving…" : version !== null ? "Change picture" : "Add the picture"}
            <input type="file" accept="image/*" className="sr-only" onChange={send} disabled={busy} />
          </label>
        </>
      )}
      <p role="status" className="text-sm text-emerald-800 empty:hidden">{said.ok}</p>
      {said.error && <p role="alert" className="text-sm text-rose-700">{said.error}</p>}
    </div>
  );
}
