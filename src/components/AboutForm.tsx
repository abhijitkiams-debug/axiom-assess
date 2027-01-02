"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { keepAbout } from "@/app/my/profile-actions";
import { fieldOf, type Errors } from "@/lib/candidates/form";
import { ABOUT, forForm, isLinkedIn, LINKS, SPARE, type About } from "@/lib/people/look";
import { Box, ReadyField, wired, type Typed } from "./FormFields";

const FIELD = Object.fromEntries(ABOUT.map((k) => { const f = fieldOf(k)!; return [k, { ...f, parts: f.parts?.map((p) => ({ ...p, needed: p.needed && !SPARE.includes(p.key) })) }]; }));
/** The form goes away: the keyboard goes on at what it changed. */
const toCard = () => document.getElementById("about-card")?.focus({ preventScroll: true });

/** The fields of the application form, for someone who works here. Whoever may is asked on the server, and so is every mistake. */
export default function AboutForm({ id, version, about, back }: { id: string; version: number; about: About; back: string }) {
  const router = useRouter();
  const had = about.links ?? [], [linkedIn, others] = [had.find(isLinkedIn) ?? "", had.filter((l) => l !== had.find(isLinkedIn))];
  const [x, setX] = useState<Typed>(() => forForm(about)), [links, setLinks] = useState([linkedIn, ...others]), [open, setOpen] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Errors>({}), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const put = (k: string, v: unknown) => { setX((old) => ({ ...old, [k]: v })); setErrors({}); };
  const link = (i: number, v: string) => { setLinks(links.map((l, j) => (j === i ? v : l))); setErrors({}); };

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    const r = await keepAbout(id, version, { ...x, links }).catch(() => ({ error: "It wasn’t saved. Check your connection and try again.", errors: undefined }));
    if ("ok" in r && r.ok) { toCard(); router.push(back, { scroll: false }); return router.refresh(); }
    setBusy(false);
    if (r.errors) {
      const first = Object.keys(r.errors)[0];
      setErrors(r.errors); setError("Look at the fields marked below. Nothing is saved yet.");
      setTimeout(() => document.getElementById(first)?.focus());
    } else setError(r.error ?? "It wasn’t saved. Try again.");
  }
  return (
    <form onSubmit={save} noValidate className="space-y-5">
      <Box at="links.0" label="LinkedIn" errors={errors} optional><input {...wired("links.0", errors)} value={links[0]} onChange={(e) => link(0, e.target.value)} inputMode="url" maxLength={300} placeholder="linkedin.com/in/yourname" autoComplete="off" /></Box>
      {ABOUT.map((k) => <ReadyField key={k} f={FIELD[k]} rule="OPTIONAL" x={x} put={put} errors={errors} open={!!open[k]} setOpen={(o) => setOpen((old) => ({ ...old, [k]: o }))} />)}
      {links.slice(1).map((l, i) => <Box key={i} at={`links.${i + 1}`} label="Another link" errors={errors} optional><input {...wired(`links.${i + 1}`, errors)} value={l} onChange={(e) => link(i + 1, e.target.value)} inputMode="url" maxLength={300} autoComplete="off" /></Box>)}
      {links.length < LINKS && <button type="button" className="btn-outline btn-sm" onClick={() => { const at = `links.${links.length}`; setLinks([...links, ""]); setTimeout(() => document.getElementById(at)?.focus()); }}>Add another link</button>}
      {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      <div className="flex flex-wrap gap-2"><button className="btn-primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button><Link href={back} scroll={false} className="btn-ghost" onClick={toCard}>Cancel</Link></div>
    </form>
  );
}
