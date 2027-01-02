"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { MAY_WRITE } from "@/lib/agent/words";
import { checkForm, fieldOf, STEPS, type Errors, type Form, type Kind } from "@/lib/candidates/form";
import { fromSent } from "@/lib/candidates/profile";
import type { Day } from "@/lib/people/fields";
import CandidateProfile from "./CandidateProfile";
import CopyLink from "./CopyLink";
import { Asked, Box, ReadyField, wired, type Typed } from "./FormFields";
import { Notice } from "./forms";
import { cx } from "./ui";

const MAX_BYTES = 5 * 1024 * 1024; // the server checks again
const newKey = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
const KIND_WORDS: Record<Kind, [string, string]> = { FRESHER: ["I’m a fresher", "I haven’t worked yet, apart from internships."], EXPERIENCED: ["I’m experienced", "I have worked, here or elsewhere."] };
const LAST = STEPS.length - 1;
/** The step a mistake is on. */
const stepOf = (at: string) => { const key = at.split(".")[0]; return key === "consent" ? LAST : key === "answers" ? 2 : fieldOf(key)?.step ?? 0; };

type Props = {
  to: string; today: Day; form: Form; consent: string; from?: string; referral?: { name: string; code: string } | null;
  preview?: boolean; // HR looks at it: every step opens, and nothing is sent
};
/**
 * Applying, or leaving a profile, in four steps (apply-page FR-2 to FR-5). Nothing is kept before it is sent. What was typed stays if sending fails. The key stays
 * too, so sending again after a lost connection is one application, not two.
 */
export default function ApplyForm({ to, today, form: given, consent, from = "", referral = null, preview }: Props) {
  const key = useRef(""), top = useRef<HTMLHeadingElement>(null), done = useRef<HTMLHeadingElement>(null);
  const [form, setForm] = useState(given); // the server says so if it changed since
  const [step, setStep] = useState(0), [who, setWho] = useState({ name: "", email: "", phone: "" }), [file, setFile] = useState<File | null>(null);
  const [x, setX] = useState<Typed>({}), [open, setOpen] = useState<Record<string, boolean>>({}), [agreed, setAgreed] = useState(false), [trap, setTrap] = useState("");
  const [errors, setErrors] = useState<Errors>({}), [error, setError] = useState(""), [busy, setBusy] = useState(false), [link, setLink] = useState(""), [referred, setReferred] = useState(referral);
  const kind = form.kinds.length === 1 ? form.kinds[0] : (x.kind as Kind | undefined);
  const touched = !preview && !link && (!!file || !!who.name || Object.keys(x).length > 0);

  const [ready, setReady] = useState(false); // what is typed before the page has loaded would be lost
  useEffect(() => setReady(true), []);
  useEffect(() => { if (link) done.current?.focus(); }, [link]);
  useEffect(() => {
    if (!touched) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [touched]);

  // The browser's own Back goes a step back, not off the page with everything typed.
  useEffect(() => {
    const back = (e: PopStateEvent) => { setStep(Number(e.state?.step) || 0); setErrors({}); setError(""); };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);

  const put = (k: string, v: unknown) => { setX((old) => ({ ...old, [k]: v })); setErrors({}); };
  const pick = (f: File | null) => { setFile(f); setErrors({}); setTimeout(() => document.getElementById("file")?.focus()); }; // the one takes the place of the other
  const person = (k:keyof typeof who) => ({ ...wired(k, errors), value: who[k], onChange: (e: { target: { value: string } }) => { setWho({ ...who, [k]: e.target.value }); setErrors({}); } });
  const fields = kind ? form.fields[kind].map(({ key, rule }) => ({ f: fieldOf(key)!, rule })) : [], questions = form.questions.filter((q) => !q.asks || q.asks === kind);
  const steps = STEPS.map((_, i) => i).filter((i) => i === 0 || i === LAST || !kind || fields.some(({ f }) => f.step === i) || (i === 2 && questions.length > 0));
  const title = (i: number) => (i === 1 && kind === "FRESHER" ? "Education and more" : STEPS[i]);

  /** Every mistake there is, by field: the server's own check, and the few things it reads beside it. */
  const sent = { ...x, kind };
  function check(): Errors {
    const said = checkForm(form, sent, today), out: Errors = "errors" in said ? { ...said.errors } : {}, digits = who.phone.replace(/\D/g, "").length;
    if (!who.name.trim()) out.name = "Enter your name.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(who.email.trim())) out.email = "Enter your email address, such as name@example.com.";
    if (!/^\+?[\d\s().-]+$/.test(who.phone.trim()) || digits < 7 || digits > 15) out.phone = "Enter a phone number, such as +91 98765 43210.";
    if (!file?.size) out.file = "Add your resume, as a PDF or Word file."; else if (file.size > MAX_BYTES) out.file = "The file is too large. The limit is 5 MB.";
    return out;
  }
  /** To a step, at its top; or with mistakes, at the first of them on the page. */
  function go(i: number, wrong: Errors = {}) {
    if (i !== step && !preview) window.history.pushState({ step: i }, "");
    setStep(i); setErrors(wrong); setError("");
    setTimeout(() => {
      const first = [...document.querySelectorAll<HTMLElement>("[id]")].find((el) => Object.hasOwn(wrong, el.id)), el = first ?? top.current;
      el?.focus({ preventScroll: true });
      el?.scrollIntoView({ block: first ? "center" : "start" });
    });
  }
  const mend = (wrong: Errors) => { const i = Math.min(...Object.keys(wrong).map(stepOf)); go(i, Object.fromEntries(Object.entries(wrong).filter(([at]) => stepOf(at) === i))); };

  async function next(e: FormEvent) {
    e.preventDefault();
    const wrong = preview ? {} : check(), here = Object.fromEntries(Object.entries(wrong).filter(([at]) => stepOf(at) <= step));
    if (Object.keys(here).length) return mend(here);
    if (step !== LAST) return go(steps[steps.indexOf(step) + 1]);
    if (preview) return;
    if (!agreed) return go(LAST, { consent: "Tick the box to agree, then send it." });
    const body = new FormData();
    for (const [k, v] of Object.entries({ ...who, file: file!, form: JSON.stringify(sent), consent: consent.includes(MAY_WRITE) ? "write" : "yes", key: (key.current ||= newKey()), from, trap, ...(referred && { ref: referred.code }) })) body.set(k, v);
    setBusy(true); setError("");
    try {
      const r = await fetch(to, { method: "POST", body });
      const said = (await r.json().catch(() => ({}))) as { link?: string; error?: string; fields?: Errors; form?: Form };
      if (r.ok && said.link) return setLink(window.location.origin + said.link);
      if (said.form) {
        const now = said.form;
        setForm(now);
        // A choice HR has taken away is drawn no more, so nobody could take it off again.
        setX((old) => ({ ...old, answers: Object.fromEntries(Object.entries((old.answers ?? {}) as Typed).map(([k, v]) => { const c = now.questions.find((q) => q.key === k)?.choices; return [k, !c?.length ? v : Array.isArray(v) ? v.filter((one) => c.includes(one)) : c.includes(v as string) ? v : ""]; })) }));
      }
      if (said.fields && Object.keys(said.fields).length) mend(said.fields);
      setError((said.form?.kinds.length === 1 && said.fields?.kind) || said.error || "It wasn’t sent. Try again."); // with one kind there is no such field to say it at
    } catch {
      setError("It wasn’t sent. Check your connection and try again. What you typed is still here.");
    } finally { setBusy(false); }
  }

  if (link) return (
    <div className="card p-6 md:p-8">
      <h2 ref={done} tabIndex={-1} className="font-display text-2xl font-semibold text-ink-900 focus:outline-none">We have it. Thank you.</h2>
      <p className="mt-2 text-ink-700">Save this link. It’s the only way to see where you stand or to withdraw, and we can’t send it to you later.</p>
      <p className="mt-4 break-all rounded-lg bg-ink-50 px-3 py-2 font-mono text-xs text-ink-800">{link}</p>
      <div className="mt-4 flex flex-wrap items-start gap-2"><CopyLink url={link} label="Copy your link" /><a href={link} className="btn-ghost btn-sm">See where you stand</a></div>
    </div>
  );

  const checked = step === LAST ? checkForm(form, sent, today) : null;
  return (
    <form onSubmit={next} noValidate><fieldset disabled={!ready} className="space-y-5">
      {referred && (
        <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg bg-ink-50 px-4 py-3 text-sm">
          <p className="min-w-0 flex-1 basis-56 break-words text-ink-700"><span className="font-semibold text-ink-900">{referred.name} referred you.</span> If you apply, they’ll see your name and how far you get, and nothing else.</p>
          <button type="button" className="btn-outline btn-sm" aria-label={`Remove ${referred.name}`} onClick={() => { setReferred(null); top.current?.focus(); }}>Remove</button>
        </div>
      )}
      <div>
        <div aria-hidden className="mb-3 flex gap-1.5">{steps.map((i) => <span key={i} className={cx("h-1 flex-1 rounded-full", i <= step ? "bg-brand-600" : "bg-ink-200")} />)}</div>
        <h3 ref={top} tabIndex={-1} className="scroll-mt-8 text-lg font-semibold text-ink-900 focus:outline-none">{title(step)} <span className="ml-1 text-sm font-normal text-ink-500">Step {steps.indexOf(step) + 1} of {steps.length}</span></h3>
      </div>

      {step !== LAST && (
        <div className="card space-y-5 p-5 md:p-7">
          {step === 0 && <>
            {form.kinds.length > 1 && (
              <Box at="kind" label="Which are you?" errors={errors} group>
                <div className="grid gap-3 sm:grid-cols-2">{form.kinds.map((k) => (
                  <label key={k} className={cx("flex cursor-pointer gap-3 rounded-xl border p-4 transition focus-within:ring-2 focus-within:ring-brand-400", kind === k ? "border-brand-600 bg-brand-50" : "border-ink-200 hover:border-ink-300")}>
                    <input type="radio" name="kind" className="mt-1 accent-brand-600" checked={kind === k} onChange={() => put("kind", k)} /><span><span className="block font-semibold text-ink-900">{KIND_WORDS[k][0]}</span><span className="mt-0.5 block text-sm text-ink-600">{KIND_WORDS[k][1]}</span></span>
                  </label>
                ))}</div>
              </Box>
            )}
            <Box at="name" label="Your name" errors={errors}><input {...person("name")} autoComplete="name" maxLength={120} /></Box>
            <div className="grid gap-5 sm:grid-cols-2">
              <Box at="email" label="Email" errors={errors}><input {...person("email")} type="email" autoComplete="email" maxLength={200} /></Box>
              <Box at="phone" label="Phone" errors={errors}><input {...person("phone")} type="tel" autoComplete="tel" maxLength={40} /></Box>
            </div>
            <Box at="file" label="Resume" errors={errors} hint="PDF or Word (.docx), up to 5 MB.">
              {file
                ? <div className={cx("flex items-center justify-between gap-3 rounded-xl border py-1.5 pl-4 pr-1.5 text-sm", errors.file ? "border-rose-500" : "border-ink-200")}><span className="min-w-0 break-words font-medium text-ink-900">{file.name}</span><button id="file" type="button" aria-label={`Remove ${file.name}`} aria-describedby={errors.file ? "file-why" : undefined} className="btn-ghost btn-sm" onClick={() => pick(null)}>Remove</button></div>
                : <input {...wired("file", errors, true)} type="file" accept=".pdf,.doc,.docx,application/pdf" onChange={(e) => { const f = e.target.files?.[0]; if (f) pick(f); }} />}
            </Box>
          </>}
          {fields.filter(({ f }) => f.step === step).map(({ f, rule }) => <ReadyField key={f.key} f={f} rule={rule} x={x} put={put} errors={errors} open={!!open[f.key]} setOpen={(o) => setOpen((old) => ({ ...old, [f.key]: o }))} />)}
          {step === 2 && questions.map((q) => <Asked key={q.key} q={q} value={(x.answers as Typed | undefined)?.[q.key]} put={(v) => put("answers", { ...(x.answers as Typed), [q.key]: v })} errors={errors} />)}
        </div>
      )}

      {step === LAST && <>
        {checked && "data" in checked && file ? <CandidateProfile p={fromSent({ ...who, name: who.name.trim() }, checked.data, file.name, form)} edit={(k) => go(k === "more" ? 2 : stepOf(k))} /> : <p className="card p-5 text-sm text-ink-700">Here people see everything they typed, as HR will, and can change any of it.</p>}
        <div className="card p-5 md:p-7">
          <label className="flex items-start gap-3 text-sm text-ink-700">
            <input id="consent" type="checkbox" className="mt-1" checked={agreed} aria-invalid={errors.consent ? true : undefined} aria-describedby={errors.consent ? "consent-why" : undefined} onChange={(e) => { setAgreed(e.target.checked); setErrors({}); }} />
            <span>{consent}</span>
          </label>
          {errors.consent && <p id="consent-why" className="mt-2 text-sm text-rose-700">{errors.consent}</p>}
        </div>
      </>}
      <input type="text" name="trap" value={trap} onChange={(e) => setTrap(e.target.value)} className="hidden" tabIndex={-1} aria-hidden autoComplete="off" />

      <Notice state={error ? { error } : undefined} />
      <div className="flex flex-wrap items-center gap-3">
        {step > 0 && <button type="button" className="btn-outline" onClick={() => go(steps[steps.indexOf(step) - 1])}>Back</button>}
        {/* Leaving a box of skills adds the last one, which moves this button: so that happens once it is pressed, not under the press. */}
        <button className="btn-primary flex-1 sm:flex-none" onMouseDown={(e) => e.preventDefault()} onClick={(e) => { const at = document.activeElement; if (at !== e.currentTarget && at instanceof HTMLInputElement) at.blur(); }} disabled={busy || (preview && step === LAST)}>{step !== LAST ? "Next" : busy ? "Sending…" : "Send"}</button>
        {preview && <p className="text-sm text-ink-500">This is a preview. Nothing is sent.</p>}
      </div>
      <noscript><p className="text-sm text-ink-700">This form needs JavaScript. Switch it on in your browser, then reload the page.</p></noscript>
    </fieldset></form>
  );
}
