"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setStudentJobRoles } from "@/app/console/actions";

/** hiring-drives Part 1: HR ticks the roles a student opted for. */
export function JobRolesEditor({ userId, options, selected }: { userId: string; options: { id: string; name: string; active: boolean }[]; selected: string[] }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const form = useRef<HTMLFormElement>(null);
  return (
    <form
      ref={form}
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const ids = new FormData(form.current!).getAll("role").map(String);
        start(async () => {
          const r = await setStudentJobRoles(userId, ids);
          setMsg(r?.error ? { error: r.error } : { ok: r?.message });
        });
      }}
    >
      {options.length === 0 ? <p className="text-sm text-ink-500">No job roles yet. Add them under Candidates → Job roles, then pick them here.</p> : (
        <fieldset className="flex flex-wrap gap-x-4 gap-y-2">
          <legend className="sr-only">Roles</legend>
          {options.map((o) => (
            <label key={o.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="role" value={o.id} defaultChecked={selected.includes(o.id)} /> {o.name}{!o.active && <span className="text-xs text-ink-500">(off)</span>}
            </label>
          ))}
        </fieldset>
      )}
      {options.length > 0 && <button className="btn-outline btn-sm" disabled={pending}>{pending ? "Saving…" : "Save roles"}</button>}
      {msg.error && <p role="alert" className="text-sm text-rose-700">{msg.error}</p>}
      {msg.ok && <p role="status" className="text-sm text-emerald-700">{msg.ok}</p>}
    </form>
  );
}

/** hiring-drives Part 1: HR uploads a student's resume file (PDF or .docx, 5 MB), replacing any existing one. */
export function HrResumeUpload({ userId }: { userId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  return (
    <div className="space-y-2">
      <label className="label" htmlFor="hr-resume">Upload resume</label>
      <input
        id="hr-resume"
        type="file"
        accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        className="block text-sm"
        disabled={busy}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          setBusy(true);
          setMsg({});
          const body = new FormData();
          body.set("file", file);
          try {
            const r = await fetch(`/api/resume/${encodeURIComponent(userId)}`, { method: "POST", body });
            const j = await r.json().catch(() => ({}));
            if (!r.ok) setMsg({ error: j.error ?? "Upload failed. Try again." });
            else { setMsg({ ok: "Resume uploaded." }); router.refresh(); }
          } catch {
            setMsg({ error: "Upload failed. Try again." });
          } finally {
            setBusy(false);
            e.target.value = "";
          }
        }}
      />
      {busy && <p className="text-sm text-ink-500">Uploading…</p>}
      {msg.error && <p role="alert" className="text-sm text-rose-700">{msg.error}</p>}
      {msg.ok && <p role="status" className="text-sm text-emerald-700">{msg.ok}</p>}
    </div>
  );
}
