"use client";
import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import CoverPicture, { covered, TO_COVER, type Cover } from "./CoverPicture";
import { asJpeg, drawn } from "./redraw";
import { Field } from "./ui";

const SIDE = 1600, PICTURE = 2 * 1024 * 1024, PDF = 5 * 1024 * 1024; // the server checks again
const COVERED = ["aadhaar-front", "aadhaar-back"];

/** One paper: chosen, made smaller, for Aadhaar covered, and sent (field-hiring FR-B3). `needed`: the form stands open. `has`: what needn't be typed again. `to`: who keeps it. `first`: none is here yet. */
export default function PaperUpload({ id, ask, needed, today, own, has, to = "/api/papers", first }: { id: string; ask: { id: string; name: string }; needed: boolean; today: string; own: boolean; has: { pan: boolean; aadhaar: boolean; dra?: boolean }; to?: "/api/papers" | "/api/employee-papers"; first?: boolean }) {
  const router = useRouter(), aadhaar = COVERED.includes(ask.id);
  const [asked, setAsked] = useState(false), [busy, setBusy] = useState(false), [said, setSaid] = useState<{ error?: string; ok?: string }>({});
  const [file, setFile] = useState<{ name: string; pdf?: File; picture?: HTMLCanvasElement } | null>(null), [covers, setCovers] = useState<Cover[]>(TO_COVER), [sure, setSure] = useState(false);
  // Opening, closing and sending take away the button that was pressed; the keyboard stays with this paper.
  const box = useRef<HTMLDivElement>(null), stay = () => box.current?.focus({ preventScroll: true });

  async function choose(e: ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget, f = input.files?.[0];
    input.value = "";
    if (!f) return;
    setSaid({}); setFile(null); setSure(false); setCovers(TO_COVER);
    if (f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf")) {
      if (aadhaar) return setSaid({ error: "Choose a picture of the card, so that its number can be covered." });
      return f.size > PDF ? setSaid({ error: "The file is too large. The limit is 5 MB." }) : setFile({ name: f.name, pdf: f });
    }
    const picture = await drawn(f, SIDE).catch(() => null);
    if (picture) setFile({ name: f.name, picture });
    else setSaid({ error: `This file can’t be opened. Choose a ${aadhaar ? "JPEG or PNG" : "JPEG, PNG or PDF"}.` });
  }
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!file) return setSaid({ error: "Choose a file first." });
    const body = new FormData(e.currentTarget);
    setBusy(true); setSaid({});
    try {
      body.append("file", file.pdf ?? (aadhaar ? await covered(file.picture!, covers, PICTURE) : await asJpeg(file.picture!, PICTURE)), file.pdf ? "paper.pdf" : "paper.jpg");
      const r = await fetch(to, { method: "POST", body });
      if (r.ok) { setFile(null); setSure(false); setAsked(false); setSaid({ ok: `${ask.name} is sent.` }); stay(); router.refresh(); }
      else { setSaid({ error: ((await r.json().catch(() => ({}))) as { error?: string }).error ?? "It wasn’t sent. Try again." }); if (!own) router.refresh(); } // HR sees then whose the PAN is
    } catch {
      setSaid({ error: "It wasn’t sent. Check your connection and try again." });
    }
    setBusy(false);
  }
  const Day = ({ name, label, min, max }: { name: string; label: string; min?: string; max?: string }) => <Field label={label}><input name={name} type="date" className="input" min={min} max={max} required /></Field>;
  return (
    <div ref={box} tabIndex={-1} role="group" aria-label={ask.name} className="space-y-3 outline-none">
      {needed || asked ? (
        <form onSubmit={send} className="space-y-4">
          <input type="hidden" name="id" value={id} /><input type="hidden" name="ask" value={ask.id} />
          <div className="grid gap-4 sm:grid-cols-2 [&:empty]:hidden">
            {ask.id === "aadhaar-front" && <Field label={`Last four digits${has.aadhaar ? " (only to change them)" : ""}`} hint="Never the whole number."><input name="last4" className="input" inputMode="numeric" pattern="\d{4}" maxLength={4} title="Four digits" autoComplete="off" required={!has.aadhaar} /></Field>}
            {ask.id === "pan" && <Field label={`PAN${has.pan ? " (only to change it)" : ""}`}><input name="pan" className="input uppercase" maxLength={10} placeholder="ABCPE1234F" autoComplete="off" autoCapitalize="characters" required={!has.pan} /></Field>}
            {ask.id === "dra" && <Field label={`Certificate number${has.dra ? " (only to change it)" : ""}`}><input name="draNumber" className="input" maxLength={40} autoComplete="off" required={!has.dra} /></Field>}
            {ask.id === "police" && Day({ name: "issuedOn", label: "Issued on", max: today })}
            {["police", "licence", "passport"].includes(ask.id) && Day({ name: "expiresOn", label: "Expires on", min: today })}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <label className={`btn-outline btn-sm w-fit cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand-400 ${busy ? "pointer-events-none opacity-60" : ""}`}>
              {file ? "Choose another" : aadhaar ? "Choose a picture" : "Choose a picture or PDF"}<span className="sr-only"> of {ask.name}</span>
              <input type="file" accept={aadhaar ? "image/*" : "image/*,application/pdf"} className="sr-only" onChange={choose} disabled={busy} />
            </label>
            {file && <span className="min-w-0 text-sm text-ink-700 [overflow-wrap:anywhere]">{file.name}</span>}
          </div>
          {aadhaar && file?.picture && (
            <>
              <CoverPicture picture={file.picture} covers={covers} onChange={(c) => { setCovers(c); setSure(false); }} />
              <label className="flex items-start gap-3 text-sm"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-brand-600" />I can’t read the first eight digits or the QR code in this picture</label>
            </>
          )}
          {file && <div className="flex flex-wrap gap-2"><button className="btn-primary btn-sm" disabled={busy || (aadhaar && !sure)}>{busy ? "Sending…" : "Send"}</button>{!needed && <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={() => { setAsked(false); setFile(null); stay(); }}>Cancel</button>}</div>}
        </form>
      ) : <button type="button" className="btn-ghost btn-sm -ml-3" onClick={() => { setAsked(true); setSaid({}); stay(); }}>{own ? "Send" : "Add"} {first ? "it" : "a newer one"}<span className="sr-only">{first ? ":" : " of"} {ask.name}</span></button>}
      <p role="status" className="text-sm text-emerald-800 empty:hidden">{said.ok}</p>
      {said.error && <p role="alert" className="text-sm text-rose-700">{said.error}</p>}
    </div>
  );
}
