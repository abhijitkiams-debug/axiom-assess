"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { MAY_WRITE } from "@/lib/agent/words";
import CopyLink from "./CopyLink";
import { Notice } from "./forms";
import { Field } from "./ui";

const MAX_BYTES = 5 * 1024 * 1024; // the server checks again
const newKey = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");

/** What was typed stays if sending fails. The key stays too, so sending again after a lost connection is one application, not two. */
export default function ApplyForm({ slug, id, from, referral, consent }: { slug: string; id: string; from: string; referral: { name: string; code: string } | null; consent: string }) {
  const key = useRef("");
  const title = useRef<HTMLHeadingElement>(null);
  const [referred, setReferred] = useState(referral);
  const done = useRef<HTMLHeadingElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [link, setLink] = useState("");
  useEffect(() => { if (link) done.current?.focus(); }, [link]);

  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const body = new FormData(e.currentTarget);
    const file = body.get("file");
    if (file instanceof File && file.size > MAX_BYTES) return setError("The file is too large. The limit is 5 MB.");
    body.set("key", (key.current ||= newKey()));
    body.set("from", from);
    if (referred) body.set("ref", referred.code);
    setBusy(true);
    setError("");
    try {
      const r = await fetch(`/api/apply/${slug}/${id}`, { method: "POST", body });
      const said = (await r.json().catch(() => ({}))) as { link?: string; error?: string };
      if (r.ok && said.link) return setLink(window.location.origin + said.link);
      setError(said.error ?? "It wasn’t sent. Try again.");
    } catch {
      setError("It wasn’t sent. Check your connection and try again. What you typed is still here.");
    }
    setBusy(false);
  }

  if (link) {
    return (
      <div className="card p-6 md:p-8">
        <h2 ref={done} tabIndex={-1} className="font-display text-2xl font-semibold text-ink-900 focus:outline-none">We have your application</h2>
        <p className="mt-2 text-ink-700">Save this link. It’s the only way to see where you stand, and we can’t send it to you later.</p>
        <p className="mt-4 break-all rounded-lg bg-ink-50 px-3 py-2 font-mono text-xs text-ink-800">{link}</p>
        <div className="mt-4 flex flex-wrap items-start gap-2">
          <CopyLink url={link} label="Copy your link" />
          <a href={link} className="btn-ghost btn-sm">See where you stand</a>
        </div>
      </div>
    );
  }
  return (
    <form onSubmit={send} className="card space-y-4 p-6 md:p-8">
      <h2 ref={title} tabIndex={-1} className="font-display text-2xl font-semibold text-ink-900 focus:outline-none">Apply</h2>
      {referred && (
        <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg bg-ink-50 px-4 py-3 text-sm">
          <p className="min-w-0 flex-1 basis-56 break-words text-ink-700"><span className="font-semibold text-ink-900">{referred.name} referred you.</span> If you apply, they’ll see your name and how far you get, and nothing else.</p>
          <button type="button" className="btn-outline btn-sm" aria-label={`Remove ${referred.name}`} onClick={() => { setReferred(null); title.current?.focus(); }}>Remove</button>
        </div>
      )}
      <Field label="Your name"><input name="name" className="input" autoComplete="name" required maxLength={120} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Email"><input name="email" type="email" className="input" autoComplete="email" required maxLength={200} /></Field>
        <Field label="Phone"><input name="phone" type="tel" className="input" autoComplete="tel" required maxLength={40} /></Field>
      </div>
      <Field label="Resume" hint="PDF or Word (.docx), up to 5 MB."><input name="file" type="file" className="input" accept=".pdf,.doc,.docx,application/pdf" required /></Field>
      <Field label="A link (optional)" hint="Your LinkedIn, portfolio or GitHub."><input name="link" className="input" inputMode="url" autoComplete="url" autoCapitalize="none" maxLength={300} /></Field>
      <Field label="A short note (optional)"><textarea name="note" className="input" rows={4} maxLength={2000} /></Field>
      <label className="flex items-start gap-3 text-sm text-ink-700">
        <input type="checkbox" name="consent" value={consent.includes(MAY_WRITE) ? "write" : "yes"} required className="mt-1" />
        <span>{consent}</span>
      </label>
      <button className="btn-primary w-full sm:w-auto" disabled={busy}>{busy ? "Sending…" : "Apply"}</button>
      <Notice state={error ? { error } : undefined} />
    </form>
  );
}
