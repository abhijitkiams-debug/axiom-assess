"use client";
import { useEffect, useState } from "react";

export default function ProfileCard({ attemptId, initial }: { attemptId: string; initial: string | null }) {
  const [text, setText] = useState(initial);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (text) return;
    fetch(`/api/attempts/${attemptId}/profile`, { method: "POST" })
      .then((r) => r.json())
      .then((d) => (d.profile ? setText(d.profile) : setErr(d.error ?? "Unavailable")))
      .catch(() => setErr("Unavailable"));
  }, [attemptId, text]);
  return (
    <div className="card relative overflow-hidden p-6">
      <div className="absolute right-0 top-0 h-32 w-32 rounded-full bg-brand-100 blur-2xl" />
      <div className="relative">
        <div className="kicker mb-3">✦ Your cognitive profile</div>
        {text ? (
          <p className="leading-relaxed text-ink-700">{text}</p>
        ) : err ? (
          <p className="text-sm text-ink-500">{err}</p>
        ) : (
          <div className="space-y-2" aria-label="Generating profile">
            <div className="h-3 w-full animate-pulse rounded bg-ink-100" />
            <div className="h-3 w-11/12 animate-pulse rounded bg-ink-100" />
            <div className="h-3 w-4/6 animate-pulse rounded bg-ink-100" />
          </div>
        )}
      </div>
    </div>
  );
}
