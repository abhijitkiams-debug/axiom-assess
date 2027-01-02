"use client";
import { useEffect, useState, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import { removeTheirPhoto } from "@/app/console/employee-actions";
import { removeMyPhoto } from "@/app/my/actions";
import Face from "./Face";
import { ActionButton } from "./forms";
import { redraw } from "./redraw";

/** A photo: added, changed, removed by its own person (D9), or by `hr`. */
export default function PhotoForm({ id, name, photo, hr }: { id: string; name: string; photo: boolean; hr?: boolean }) {
  const your = hr ? "The" : "Your";
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [said, setSaid] = useState("");
  const [mine, setMine] = useState(""); // just sent: the browser would show the last one again from the same address
  useEffect(() => () => { if (mine) URL.revokeObjectURL(mine); }, [mine]);
  async function send(e: ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget, file = input.files?.[0];
    if (!file) return;
    setBusy(true); setError(""); setSaid("");
    try {
      const made = await redraw(file, 512, true).catch(() => null);
      if (!made) setError("This file can’t be opened as a photo. Choose a JPEG or PNG.");
      else {
        const body = new FormData();
        body.append("file", made, "photo.jpg");
        const r = await fetch(hr ? `/api/photos?of=${id}` : "/api/photos", { method: "POST", body });
        if (r.ok) { setMine(URL.createObjectURL(made)); setSaid(`${your} photo is saved.`); router.refresh(); }
        else setError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? "It wasn’t saved. Try again.");
      }
    } catch {
      setError("It wasn’t saved. Check your connection and try again.");
    }
    input.value = "";
    setBusy(false);
  }
  return (
    <div className="flex flex-wrap items-center gap-5">
      {/* eslint-disable-next-line @next/next/no-img-element -- from this browser's own memory */}
      {mine && photo ? <img src={mine} alt="" width={96} height={96} className="h-24 w-24 shrink-0 rounded-full object-cover" /> : <Face id={id} name={name} photo={photo} large />}
      <div className="min-w-0 flex-1 basis-56 space-y-3">
        <p className="text-sm text-ink-700">Everyone who works here sees it beside {hr ? "their" : "your"} name. Where it was taken isn’t kept, and it is deleted when {hr ? "they" : "you"} leave.</p>
        <div className="flex flex-wrap gap-2">
          <label className={`btn-outline btn-sm w-fit cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand-400 ${busy ? "pointer-events-none opacity-60" : ""}`}>
            {busy ? "Saving…" : photo ? "Change photo" : "Add a photo"}
            <input type="file" accept="image/*" className="sr-only" onChange={send} disabled={busy} />
          </label>
          {photo && <ActionButton action={async () => { const r = await (hr ? removeTheirPhoto(id) : removeMyPhoto()); if (r?.error) { setSaid(""); setError(r.error); } else { setMine(""); setError(""); setSaid(`${your} photo is removed.`); } }}>Remove</ActionButton>}
        </div>
        <p role="status" className="text-sm text-emerald-800 empty:hidden">{said}</p>
        {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      </div>
    </div>
  );
}
