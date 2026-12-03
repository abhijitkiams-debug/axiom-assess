"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, fmtDate } from "@/components/ui";
import type { Profile } from "@/lib/profile";

export type ResumeInfo = { name: string; size: number; uploadedAt: string } | null;

const MAX_BYTES = 5 * 1024 * 1024; // mirrors MAX_RESUME_BYTES; the server checks again
const kb = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / (1024 * 1024)).toFixed(1)} MB`);

/** Upload or replace the candidate's resume (PDF or DOCX, ≤ 5 MB). */
export function ResumeUpload({ userId, current, onResult }: { userId: string; current: ResumeInfo; onResult?: (r: { suggestions?: Profile; note?: string }) => void }) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [inputKey, setInputKey] = useState(0);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  function pick(f: File | null) {
    setMsg(null);
    if (f && f.size > MAX_BYTES) { setFile(null); setMsg({ ok: false, text: "The file is too large. The limit is 5 MB." }); return; }
    setFile(f);
  }

  async function upload() {
    if (!file) return;
    setBusy(true);
    setMsg(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/me/resume", { method: "POST", body: fd });
      const body = (await res.json().catch(() => ({}))) as { error?: string; suggestions?: Profile; note?: string };
      if (!res.ok) { setMsg({ ok: false, text: body.error ?? "Upload failed. Try again." }); return; }
      setMsg({ ok: true, text: body.suggestions ? "Resume uploaded. Review the suggestions below." : "Resume uploaded." });
      onResult?.({ suggestions: body.suggestions, note: body.note });
      setFile(null);
      setInputKey((k) => k + 1); // clears the chosen file name
      router.refresh();
    } catch {
      setMsg({ ok: false, text: "Upload failed. Check your connection and try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Resume" className="mb-6">
      <div className="space-y-3">
        {current ? (
          <p className="text-sm text-ink-700">
            <span className="font-medium text-ink-900">{current.name}</span> · {kb(current.size)} · uploaded {fmtDate(current.uploadedAt)}{" "}
            <a className="font-semibold text-brand-700 hover:underline" href={`/api/resume/${encodeURIComponent(userId)}`}>Download</a>
          </p>
        ) : (
          <p className="text-sm text-ink-500">No resume uploaded</p>
        )}
        <label className="block">
          <span className="label">{current ? "Replace with a new file" : "Upload a file"} (PDF or Word .docx, up to 5 MB)</span>
          <input key={inputKey} type="file" accept=".pdf,.docx" disabled={busy} className="block text-sm" onChange={(e) => pick(e.target.files?.[0] ?? null)} />
        </label>
        <button type="button" className="btn-primary btn-sm" disabled={!file || busy} onClick={upload}>
          {busy ? "Uploading…" : "Upload"}
        </button>
        {msg && (
          <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800" : "rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700"}>
            {msg.text}
          </p>
        )}
      </div>
    </Card>
  );
}
