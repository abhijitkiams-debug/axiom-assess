"use client";
import { createContext, useContext, useState, type ReactNode } from "react";
import { useFormState } from "react-dom";
import { saveProfile } from "@/app/me/profile/actions";
import { Card } from "@/components/ui";
import { Notice, Submit } from "@/components/forms";
import type { Profile } from "@/lib/profile";

/** Suggestions from a resume upload; `id` changes per upload so the review panel starts fresh. */
export type Review = { id: number; suggestions?: Profile; note?: string };
export type ProfileFormProps = { initial: Profile; review?: Review; children?: ReactNode }; // children render above the fields

type Edu = Profile["education"][number];
type Exp = Profile["experience"][number];

const blankEdu: Edu = { institution: "", degree: "", field: "", score: "" };
const blankExp: Exp = { organisation: "", title: "", start: "", end: "", description: "" };

/** First error at `key` or any `key.N...` path; used where there is no per-item input to show it. */
const firstErr = (errs: Record<string, string>, key: string) => errs[key] ?? errs[Object.keys(errs).find((k) => k.startsWith(key + ".")) ?? ""];

const ErrCtx = createContext<Record<string, string>>({});

/** Array-level error (e.g. too many rows) at exactly `k`; per-row errors show next to their inputs. */
function ArrErr({ k }: { k: string }) {
  const msg = useContext(ErrCtx)[k];
  return msg ? <p role="alert" className="text-xs text-rose-700">{msg}</p> : null;
}

/** Labelled input wrapper with the field-level error for path `k`. Module-level so inputs keep focus across renders. */
function L({ label, k, children }: { label: string; k: string; children: ReactNode }) {
  const msg = useContext(ErrCtx)[k];
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {msg && <span role="alert" className="mt-1 block text-xs text-rose-700">{msg}</span>}
    </label>
  );
}

const FIELDS: { k: keyof Profile; label: string }[] = [
  { k: "phone", label: "Phone" },
  { k: "summary", label: "Summary" },
  { k: "links", label: "Links" },
  { k: "education", label: "Education" },
  { k: "experience", label: "Experience" },
  { k: "skills", label: "Skills" },
];
const span = (a?: string | number, b?: string | number) => (a || b ? ` (${a ?? ""}–${b ?? ""})` : "");
/** Read-only text for a field value; "—" when empty. */
function show(p: Profile, k: keyof Profile): string {
  const s =
    k === "education" ? p.education.map((e) => [[e.degree, e.field].filter(Boolean).join(" "), e.institution].filter(Boolean).join(", ") + span(e.startYear, e.endYear)).join("; ")
    : k === "experience" ? p.experience.map((e) => [e.title, e.organisation].filter(Boolean).join(", ") + span(e.start, e.end)).join("; ")
    : Array.isArray(p[k]) ? (p[k] as string[]).join(", ")
    : (p[k] as string);
  return s || "—";
}

/** FR-010: each suggested field next to the current value. Choosing only edits the form; Save persists. */
function SuggestionReview({ review, current, use }: { review: Review; current: Profile; use: (keys: (keyof Profile)[]) => void }) {
  const [decided, setDecided] = useState<Set<keyof Profile>>(new Set());
  const s = review.suggestions;
  const open = s ? FIELDS.filter(({ k }) => !decided.has(k) && show(s, k) !== "—" && show(s, k) !== show(current, k)) : [];
  const done = (keys: (keyof Profile)[]) => setDecided((d) => new Set([...d, ...keys]));
  if (review.note) return <p role="status" className="rounded-lg bg-ink-100 px-3 py-2 text-sm text-ink-700">{review.note}</p>;
  if (!s) return null;
  return (
    <Card
      title="Suggestions from your resume"
      action={open.length > 1 && <button type="button" className="btn-outline btn-sm" onClick={() => { use(open.map((f) => f.k)); done(open.map((f) => f.k)); }}>Use all</button>}
    >
      {open.length === 0 ? (
        <p role="status" className="text-sm text-ink-500">Nothing left to review. Check the fields below, then save your profile.</p>
      ) : (
        <ul className="space-y-4">
          {open.map(({ k, label }) => (
            <li key={k} className="space-y-2">
              <p className="text-sm font-semibold text-ink-800">{label}</p>
              <div className="grid gap-2 text-sm sm:grid-cols-2">
                <p className="text-ink-500"><span className="label">Yours</span>{show(current, k)}</p>
                <p className="text-ink-900"><span className="label">Suggested</span>{show(s, k)}</p>
              </div>
              <div className="flex gap-2">
                <button type="button" className="btn-primary btn-sm" aria-label={`Use suggested ${label.toLowerCase()}`} onClick={() => { use([k]); done([k]); }}>Use</button>
                <button type="button" className="btn-ghost btn-sm" aria-label={`Keep my ${label.toLowerCase()}`} onClick={() => done([k])}>Keep mine</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-xs text-ink-400">Nothing is saved until you press Save profile.</p>
    </Card>
  );
}

export function ProfileForm({ initial, review, children }: ProfileFormProps) {
  const [p, setP] = useState<Profile>(initial);
  const [tag, setTag] = useState("");
  const [skillNote, setSkillNote] = useState("");
  const [state, formAction] = useFormState(saveProfile, undefined);
  const errs = state?.fieldErrors ?? {};

  const set = <K extends keyof Profile>(k: K, v: Profile[K]) => setP((s) => ({ ...s, [k]: v }));
  const setAt = <T,>(list: T[], i: number, patch: Partial<T>) => list.map((x, j) => (j === i ? { ...x, ...patch } : x));
  const without = <T,>(list: T[], i: number) => list.filter((_, j) => j !== i);
  const yearVal = (s: string) => (s === "" ? undefined : Number(s));

  const addTags = (raw: string) => {
    const toks = raw.split(",").map((s) => s.trim()).filter(Boolean);
    const long = toks.filter((s) => s.length > 40).length;
    const next = [...p.skills];
    for (const t of toks) if (t.length <= 40 && !next.some((s) => s.toLowerCase() === t.toLowerCase())) next.push(t);
    if (toks.length) set("skills", next.slice(0, 50));
    const notes = [long ? "Skills can be up to 40 characters." : "", next.length > 50 ? `Only the first 50 skills are kept; ${next.length - 50} not added.` : ""];
    setSkillNote(notes.filter(Boolean).join(" "));
    setTag("");
  };

  const invalid = (k: string) => (errs[k] ? true : undefined);

  return (
    <ErrCtx.Provider value={errs}>
    <form action={formAction} className="space-y-6">
      <input type="hidden" name="profile" value={JSON.stringify(p)} />
      {children}
      {review && <SuggestionReview key={review.id} review={review} current={p} use={(keys) => setP((s) => ({ ...s, ...Object.fromEntries(keys.map((k) => [k, review.suggestions?.[k] ?? s[k]])) }))} />}

      <Card title="Contact and summary">
        <div className="space-y-4">
          <L label="Phone" k="phone">
            <input className="input" type="tel" value={p.phone} aria-invalid={invalid("phone")} onChange={(e) => set("phone", e.target.value)} placeholder="+91 98765 43210" />
          </L>
          <L label="Summary" k="summary">
            <textarea className="input" rows={4} maxLength={1000} value={p.summary} aria-invalid={invalid("summary")} onChange={(e) => set("summary", e.target.value)} />
            <span className="mt-1 block text-right text-xs text-ink-400">{p.summary.length} / 1000</span>
          </L>
        </div>
      </Card>

      <Card
        title="Links"
        action={<button type="button" className="btn-outline btn-sm" disabled={p.links.length >= 5} onClick={() => set("links", [...p.links, ""])}>Add link</button>}
      >
        <div className="space-y-3">
          <ArrErr k="links" />
          {p.links.length === 0 && <p className="text-sm text-ink-500">GitHub, LinkedIn, portfolio. Up to 5.</p>}
          {p.links.map((l, i) => (
            <div key={i} className="flex items-end gap-2">
              <div className="flex-1">
                <L label={`Link ${i + 1}`} k={`links.${i}`}>
                  <input className="input" type="url" value={l} aria-invalid={invalid(`links.${i}`)} onChange={(e) => set("links", p.links.map((x, j) => (j === i ? e.target.value : x)))} placeholder="https://" />
                </L>
              </div>
              <button type="button" className="btn-ghost btn-sm" onClick={() => set("links", without(p.links, i))} aria-label={`Remove link ${i + 1}`}>Remove</button>
            </div>
          ))}
        </div>
      </Card>

      <Card
        title="Education"
        action={<button type="button" className="btn-outline btn-sm" disabled={p.education.length >= 5} onClick={() => set("education", [...p.education, { ...blankEdu }])}>Add education</button>}
      >
        <div className="space-y-5">
          <ArrErr k="education" />
          {p.education.length === 0 && <p className="text-sm text-ink-500">Add your degrees and schools. Up to 5.</p>}
          {p.education.map((e, i) => {
            const up = (patch: Partial<Edu>) => set("education", setAt(p.education, i, patch));
            const k = (f: string) => `education.${i}.${f}`;
            return (
              <fieldset key={i} className="grid gap-3 sm:grid-cols-2">
                <legend className="mb-2 text-sm font-semibold text-ink-800">Education {i + 1}</legend>
                <div className="sm:col-span-2">
                  <L label="Institution" k={k("institution")}><input className="input" value={e.institution} aria-invalid={invalid(k("institution"))} onChange={(x) => up({ institution: x.target.value })} /></L>
                </div>
                <L label="Degree" k={k("degree")}><input className="input" value={e.degree} aria-invalid={invalid(k("degree"))} onChange={(x) => up({ degree: x.target.value })} /></L>
                <L label="Field" k={k("field")}><input className="input" value={e.field} aria-invalid={invalid(k("field"))} onChange={(x) => up({ field: x.target.value })} /></L>
                <L label="Start year" k={k("startYear")}><input className="input" type="number" value={e.startYear ?? ""} aria-invalid={invalid(k("startYear"))} onChange={(x) => up({ startYear: yearVal(x.target.value) })} /></L>
                <L label="End year" k={k("endYear")}><input className="input" type="number" value={e.endYear ?? ""} aria-invalid={invalid(k("endYear"))} onChange={(x) => up({ endYear: yearVal(x.target.value) })} /></L>
                <L label="Score" k={k("score")}><input className="input" value={e.score} aria-invalid={invalid(k("score"))} onChange={(x) => up({ score: x.target.value })} placeholder="8.5 CGPA or 82%" /></L>
                <div className="flex items-end justify-end">
                  <button type="button" className="btn-ghost btn-sm" onClick={() => set("education", without(p.education, i))} aria-label={`Remove education ${i + 1}`}>Remove</button>
                </div>
              </fieldset>
            );
          })}
        </div>
      </Card>

      <Card
        title="Experience"
        action={<button type="button" className="btn-outline btn-sm" disabled={p.experience.length >= 10} onClick={() => set("experience", [...p.experience, { ...blankExp }])}>Add experience</button>}
      >
        <div className="space-y-5">
          <ArrErr k="experience" />
          {p.experience.length === 0 && <p className="text-sm text-ink-500">Internships and jobs. Up to 10.</p>}
          {p.experience.map((e, i) => {
            const up = (patch: Partial<Exp>) => set("experience", setAt(p.experience, i, patch));
            const k = (f: string) => `experience.${i}.${f}`;
            return (
              <fieldset key={i} className="grid gap-3 sm:grid-cols-2">
                <legend className="mb-2 text-sm font-semibold text-ink-800">Experience {i + 1}</legend>
                <L label="Organisation" k={k("organisation")}><input className="input" value={e.organisation} aria-invalid={invalid(k("organisation"))} onChange={(x) => up({ organisation: x.target.value })} /></L>
                <L label="Title" k={k("title")}><input className="input" value={e.title} aria-invalid={invalid(k("title"))} onChange={(x) => up({ title: x.target.value })} /></L>
                <L label="Start" k={k("start")}><input className="input" value={e.start} aria-invalid={invalid(k("start"))} onChange={(x) => up({ start: x.target.value })} placeholder="Jun 2024" /></L>
                <L label="End" k={k("end")}><input className="input" value={e.end} aria-invalid={invalid(k("end"))} onChange={(x) => up({ end: x.target.value })} placeholder="Aug 2024 or Present" /></L>
                <div className="sm:col-span-2">
                  <L label="Description" k={k("description")}><textarea className="input" rows={3} maxLength={1000} value={e.description} aria-invalid={invalid(k("description"))} onChange={(x) => up({ description: x.target.value })} /></L>
                </div>
                <div className="flex justify-end sm:col-span-2">
                  <button type="button" className="btn-ghost btn-sm" onClick={() => set("experience", without(p.experience, i))} aria-label={`Remove experience ${i + 1}`}>Remove</button>
                </div>
              </fieldset>
            );
          })}
        </div>
      </Card>

      <Card title="Skills">
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {p.skills.map((s, i) => (
              <span key={s} className="inline-flex items-center gap-1 rounded-full bg-ink-100 px-2.5 py-1 text-xs text-ink-800">
                {s}
                <button type="button" className="text-ink-500 hover:text-ink-900" aria-label={`Remove ${s}`} onClick={() => set("skills", without(p.skills, i))}>×</button>
              </span>
            ))}
          </div>
          <label className="block">
            <span className="label">Add a skill</span>
            <input
              className="input"
              value={tag}
              disabled={p.skills.length >= 50}
              placeholder="Type a skill, then press Enter or comma"
              onChange={(e) => (e.target.value.includes(",") ? addTags(e.target.value) : setTag(e.target.value))}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addTags(tag);
                }
              }}
              onBlur={() => addTags(tag)}
            />
            <span className="mt-1 block text-xs text-ink-400">{p.skills.length} / 50</span>
            {(skillNote || firstErr(errs, "skills")) && <span role="alert" className="mt-1 block text-xs text-rose-700">{skillNote || firstErr(errs, "skills")}</span>}
          </label>
        </div>
      </Card>

      <div className="space-y-3">
        <Notice state={state} />
        <Submit>Save profile</Submit>
      </div>
    </form>
    </ErrCtx.Provider>
  );
}
