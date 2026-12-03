"use client";
import { useState } from "react";

/** POSTs the token in the body (never a URL) and saves the response as a file. */
export default function DownloadCredentials({ token }: { token: string }) {
  const [err, setErr] = useState("");
  async function go() {
    setErr("");
    const res = await fetch("/api/credentials/download", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token }) });
    if (!res.ok) {
      setErr(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "Download failed.");
      return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(await res.blob());
    a.download = "student-credentials.xlsx";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  }
  return (
    <div>
      <button type="button" className="btn-outline btn-sm" onClick={go}>Download credentials (.xlsx)</button>
      <span className="ml-2 text-xs text-ink-400">Available for 1 hour. Temporary passwords are not shown again.</span>
      {err && <p role="alert" className="mt-2 text-xs text-rose-700">{err}</p>}
    </div>
  );
}
