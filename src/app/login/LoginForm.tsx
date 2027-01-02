"use client";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { forget, ME } from "@/lib/attendance/queue";

const DEMO = [
  { label: "Company Admin", email: "admin@axiom.test" },
  { label: "HR", email: "hr@axiom.test" },
  { label: "Interviewer", email: "interviewer@axiom.test" },
  { label: "Viewer", email: "viewer@axiom.test" },
  { label: "Organisation Admin", email: "admin@nit.test" },
  { label: "Candidate", email: "student@nit.test" },
];

export default function LoginForm({ showDemo }: { showDemo: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => forget(ME), []); // whoever marked attendance here is gone: without signal, nobody marks in their name

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await fetch("/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ identifier, password }) });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(data.error ?? "That didn't work. Check your login ID and password, then try again.");
    const next = params.get("next");
    router.replace(next && data.redirect !== "/account/password" && next.startsWith(data.redirect) ? next : data.redirect);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <div>
        <label className="label" htmlFor="identifier">Email or login ID</label>
        <input id="identifier" className="input" type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} value={identifier} onChange={(e) => setIdentifier(e.target.value)} required />
      </div>
      <div>
        <label className="label" htmlFor="password">Password</label>
        <input id="password" className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
      </div>
      {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      <button className="btn-primary w-full py-3" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      {showDemo && (
        <div className="rounded-xl border border-dashed border-ink-200 p-4">
          <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-500">Demo accounts · password Passw0rd!</div>
          <div className="flex flex-wrap gap-2">
            {DEMO.map((d) => (
              <button type="button" key={d.email} className="btn-outline btn-sm" onClick={() => { setIdentifier(d.email); setPassword("Passw0rd!"); }}>
                {d.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </form>
  );
}
