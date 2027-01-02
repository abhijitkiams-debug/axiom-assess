"use client";
import { useState, type ClipboardEvent, type KeyboardEvent, type ReactNode } from "react";
import { NOTICE_LABEL, type Errors, type FieldDef, type Part, type Question, type Rule } from "@/lib/candidates/form";
import { cx } from "./ui";

/** What is typed so far, by field. Nothing of it is checked here: checkForm does that. */
export type Typed = Record<string, unknown>;
type Put = (v: unknown) => void;
const say = (v: unknown) => (typeof v === "string" ? v : "");

/** What an input needs to stand under its label, with its mistake. */
export const wired = (at: string, errors: Errors, hint?: unknown) => ({ id: at, "aria-invalid": errors[at] ? true : undefined, "aria-describedby": [errors[at] && `${at}-why`, hint && `${at}-hint`].filter(Boolean).join(" ") || undefined, className: cx("input", errors[at] && "border-rose-500") });
export function Box({ at, label, errors, hint, optional, group, children }: { at: string; label: string; errors: Errors; hint?: ReactNode; optional?: boolean; group?: boolean; children: ReactNode }) {
  const name = <>{label}{optional && <span className="font-normal normal-case tracking-normal"> (optional)</span>}</>;
  const rest = <>{hint && <p id={`${at}-hint`} className="mt-1 text-xs text-ink-500">{hint}</p>}{errors[at] && <p id={`${at}-why`} className="mt-1 text-sm text-rose-700">{errors[at]}</p>}</>;
  return group
    ? <fieldset id={at} tabIndex={-1} aria-describedby={errors[at] ? `${at}-why` : undefined} className="min-w-0 focus:outline-none"><legend className="label">{name}</legend>{children}{rest}</fieldset>
    : <div className="min-w-0"><label htmlFor={at} className="label">{name}</label>{children}{rest}</div>;
}

/** Several short words. Enter or a comma adds one, as does leaving the box. */
function Chips({ at, label, value, put, max, errors, hint }: { at: string; label: string; value: unknown; put: Put; max: number; errors: Errors; hint?: string }) {
  const [draft, setDraft] = useState("");
  const all = Array.isArray(value) ? (value as string[]) : [];
  const add = (s: string) => {
    const more = s.split(/[,\n]/).map((w) => w.trim().slice(0, 60)).filter(Boolean);
    const next = [...all];
    for (const w of more) if (!next.some((n) => n.toLowerCase() === w.toLowerCase())) next.push(w);
    setDraft("");
    if (next.length > all.length) put(next.slice(0, max));
  };
  const key = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if ((e.key === "Enter" && draft.trim()) || e.key === ",") { e.preventDefault(); add(draft); }
    if (e.key === "Backspace" && !draft && all.length) put(all.slice(0, -1));
  };
  const paste = (e: ClipboardEvent<HTMLInputElement>) => { const s = e.clipboardData.getData("text"); if (/[,\n]/.test(s)) { e.preventDefault(); add(draft + s); } };
  return (
    <>
      {all.length > 0 && <ul aria-label={label} className="mb-2 flex flex-wrap gap-2">{all.map((w) => <li key={w} className="flex max-w-full items-center rounded-full bg-brand-50 pl-3 text-sm text-brand-700"><span className="min-w-0 break-words py-1">{w}</span><button type="button" aria-label={`Remove ${w}`} className="rounded-full px-2.5 py-1 hover:text-brand-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400" onClick={() => put(all.filter((x) => x !== w))}><svg aria-hidden viewBox="0 0 12 12" className="h-3 w-3 stroke-current stroke-2" strokeLinecap="round"><path d="M2 2l8 8M10 2l-8 8" /></svg></button></li>)}</ul>}
      {all.length < max && <input {...wired(at, errors, hint)} value={draft} onChange={(e) => (/[,\n]/.test(e.target.value) ? add(e.target.value) : setDraft(e.target.value))} onKeyDown={key} onPaste={paste} onBlur={() => add(draft)} maxLength={200} autoComplete="off" enterKeyHint="enter" />}
    </>
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** A month, kept as 2027-01. Half of one, as “2027-”, is said to be wrong by the check. */
function Month({ at, label, value, put, errors, ahead }: { at: string; label: string; value: unknown; put: Put; errors: Errors; ahead: number }) {
  const [year = "", month = ""] = say(value).split("-"), set = (y: string, m: string) => put(y || m ? `${y}-${m}` : ""), now = new Date().getFullYear() + ahead;
  return (
    <div className="grid grid-cols-2 gap-2">
      <select {...wired(at, errors)} value={month} onChange={(e) => set(year, e.target.value)}><option value="">Month</option>{MONTHS.map((m, i) => <option key={m} value={String(i + 1).padStart(2, "0")}>{m}</option>)}</select>
      <select aria-label={`${label}, year`} className={cx("input", errors[at] && "border-rose-500")} value={year} onChange={(e) => set(e.target.value, month)}><option value="">Year</option>{Array.from({ length: now - 1950 + 1 }, (_, i) => String(now - i)).map((y) => <option key={y}>{y}</option>)}</select>
    </div>
  );
}

function PartInput({ p, at, value, put, errors }: { p: Part; at: string; value: unknown; put: Put; errors: Errors }) {
  if (p.as === "check") return <label className="flex items-center gap-2 self-end py-2.5 text-sm text-ink-800"><input type="checkbox" checked={value === true} onChange={(e) => put(e.target.checked)} />{p.label}</label>;
  const box = wired(at, errors, p.hint), typing = { ...box, value: say(value), onChange: (e: { target: { value: string } }) => put(e.target.value) };
  return (
    <div className={cx("min-w-0", ["long", "chips", "link"].includes(p.as) && "sm:col-span-2")}>
      <Box at={at} label={p.label} errors={errors} hint={p.hint} optional={!p.needed}>
        {p.as === "chips" ? <Chips at={at} label={p.label} value={value} put={put} max={20} errors={errors} hint={p.hint} />
          : p.as === "month" ? <Month at={at} label={p.label} value={value} put={put} errors={errors} ahead={p.key === "until" ? 10 : 0} />
          : p.as === "choice" ? <select {...typing}><option value="">Choose</option>{p.choices!.map((c) => <option key={c}>{c}</option>)}</select>
          : p.as === "long" ? <textarea {...typing} rows={4} maxLength={2000} />
          : <input {...typing} maxLength={p.as === "link" ? 300 : p.as === "year" ? 4 : p.max && p.as === "text" ? p.max : 120} inputMode={p.as === "year" || p.as === "number" ? "numeric" : p.as === "link" ? "url" : undefined} placeholder={p.as === "year" ? "2024" : undefined} autoCapitalize={p.as === "link" ? "none" : undefined} autoComplete="off" />}
      </Box>
    </div>
  );
}

const lower = (s: string) => (/^[A-Z][A-Z]/.test(s) ? s : s[0].toLowerCase() + s.slice(1));
/** One ready-made field. What may be left out is one line until it is pressed (FR-15). */
export function ReadyField({ f, rule, x, put, errors, open, setOpen }: { f: FieldDef; rule: Rule; x: Typed; put: (key: string, v: unknown) => void; errors: Errors; open: boolean; setOpen: (open: boolean) => void }) {
  const at = f.key, value = x[at], set: Put = (v) => put(at, v), optional = rule !== "REQUIRED";
  const has = Array.isArray(value) ? value.length > 0 : value !== undefined && value !== "";
  const focus = (id: string) => setTimeout(() => document.getElementById(id)?.focus()); // once it is drawn
  const first = f.shape === "list" ? `${at}.0.${f.parts![0].key}` : f.shape === "group" ? `${at}.${f.parts![0].key}` : at;
  if (optional && !open && !has && !errors[at]) return <button type="button" id={`add-${at}`} className="btn-outline w-full !justify-start" onClick={() => { setOpen(true); focus(first); }}><svg aria-hidden viewBox="0 0 12 12" className="h-3 w-3 stroke-brand-600 stroke-2" strokeLinecap="round"><path d="M6 1v10M1 6h10" /></svg>Add {lower(f.label)}</button>;
  const box = wired(at, errors, f.hint), typing = { ...box, value: say(value), onChange: (e: { target: { value: string } }) => set(e.target.value) };
  switch (f.shape) {
    case "text": return <Box at={at} label={f.label} errors={errors} hint={f.hint} optional={optional}><input {...typing} maxLength={f.max} autoComplete={at === "city" ? "address-level2" : "off"} /></Box>;
    case "long": return <Box at={at} label={f.label} errors={errors} hint={f.hint} optional={optional}><textarea {...typing} rows={4} maxLength={f.max} /></Box>;
    case "money": return <Box at={at} label={f.label} errors={errors} hint={f.hint} optional={optional}><input {...typing} inputMode="numeric" maxLength={20} placeholder="6,00,000" autoComplete="off" /></Box>;
    case "chips": return <Box at={at} label={f.label} errors={errors} hint={f.hint} optional={optional}><Chips at={at} label={f.label} value={value} put={set} max={f.max!} errors={errors} hint={f.hint} /></Box>;
    case "years": return (
      <Box at={at} label={f.label} errors={errors} optional={optional} group>
        <div className="grid grid-cols-2 gap-2">{([["years", "Years"], ["months", "Months"]] as const).map(([k, label]) => <label key={k} className="flex min-w-0 items-center gap-2 text-sm text-ink-700"><input className={cx("input", errors[at] && "border-rose-500")} aria-invalid={errors[at] ? true : undefined} inputMode="numeric" maxLength={2} value={say(x[k])} onChange={(e) => put(k, e.target.value)} />{label}</label>)}</div>
      </Box>
    );
    case "notice": return (
      <div className="grid gap-4 sm:grid-cols-2">
        <Box at={at} label={f.label} errors={errors} optional={optional}><select {...typing}><option value="">Choose</option>{Object.entries(NOTICE_LABEL).sort(([a], [b]) => (isNaN(Number(a)) ? 999 : Number(a)) - (isNaN(Number(b)) ? 999 : Number(b))).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Box>
        {value === "SERVING" && <Box at="lastDay" label="Your last day there" errors={errors}><input {...wired("lastDay", errors)} type="date" value={say(x.lastDay)} onChange={(e) => put("lastDay", e.target.value)} /></Box>}
      </div>
    );
    case "group": {
      const e = (value ?? {}) as Typed;
      return <Box at={at} label={f.label} errors={errors} optional={optional} group><div className="grid gap-4 rounded-xl border border-ink-100 p-4 sm:grid-cols-2">{f.parts!.map((p) => <PartInput key={p.key} p={p} at={`${at}.${p.key}`} value={e[p.key]} put={(v) => set({ ...e, [p.key]: v })} errors={errors} />)}</div></Box>;
    }
    case "list": {
      const all = (has ? value : [{}]) as Typed[];
      return (
        <Box at={at} label={f.label} errors={errors} hint={f.hint} optional={optional} group>
          <div className="space-y-4">
            {all.map((e, i) => (
              <div key={i} role="group" aria-label={`${f.label} ${i + 1}`} className="rounded-xl border border-ink-100 p-4">
                <div className="grid gap-4 sm:grid-cols-2">{f.parts!.map((p) => <PartInput key={p.key} p={p} at={`${at}.${i}.${p.key}`} value={e[p.key]} put={(v) => set(all.map((o, j) => (j === i ? { ...o, [p.key]: v } : o)))} errors={errors} />)}</div>
                {(optional || all.length > 1) && <button type="button" className="btn-ghost btn-sm mt-3" onClick={() => { const left = all.filter((_, j) => j !== i); set(left); if (!left.length) setOpen(false); focus(left.length ? `${at}.${Math.max(0, i - 1)}.${f.parts![0].key}` : `add-${at}`); }}>Remove<span className="sr-only"> {f.one} {i + 1}</span></button>}
              </div>
            ))}
            {all.length < f.max! && <button type="button" className="btn-outline btn-sm" onClick={() => { set([...all, {}]); focus(`${at}.${all.length}.${f.parts![0].key}`); }}>Add another {f.one}</button>}
          </div>
        </Box>
      );
    }
  }
}

/** A question of the company's own. */
export function Asked({ q, value, put, errors }: { q: Question; value: unknown; put: Put; errors: Errors }) {
  const at = `answers.${q.key}`, optional = q.rule !== "REQUIRED", hint = q.hint ?? undefined;
  const typing = { ...wired(at, errors, hint), value: say(value), onChange: (e: { target: { value: string } }) => put(e.target.value) };
  const common = { at, label: q.words, errors, hint, optional };
  const pick = (type: "radio" | "checkbox", choices: [string, string][], on: (v: string) => boolean, press: (v: string) => void) => (
    <Box {...common} group><div className="flex flex-wrap gap-x-6 gap-y-2">{choices.map(([v, label]) => <label key={v} className="flex min-w-0 items-start gap-2 text-sm text-ink-800"><input type={type} name={at} className="mt-0.5" checked={on(v)} onChange={() => press(v)} /><span className="min-w-0 break-words">{label}</span></label>)}</div></Box>
  );
  const many = Array.isArray(value) ? (value as string[]) : [];
  switch (q.kind) {
    case "YESNO": return pick("radio", [["yes", "Yes"], ["no", "No"]], (v) => value === v, put);
    case "MANY": return pick("checkbox", q.choices.map((c) => [c, c]), (v) => many.includes(v), (v) => put(many.includes(v) ? many.filter((m) => m !== v) : [...many, v]));
    case "ONE": return q.choices.length <= 5 ? pick("radio", q.choices.map((c) => [c, c]), (v) => value === v, put) : <Box {...common}><select {...typing}><option value="">Choose</option>{q.choices.map((c) => <option key={c}>{c}</option>)}</select></Box>;
    case "LONG": return <Box {...common}><textarea {...typing} rows={4} maxLength={2000} /></Box>;
    default: return <Box {...common}><input {...typing} type={q.kind === "DATE" ? "date" : "text"} inputMode={q.kind === "NUMBER" ? "decimal" : undefined} maxLength={q.kind === "NUMBER" ? 20 : 300} autoComplete="off" /></Box>;
  }
}
