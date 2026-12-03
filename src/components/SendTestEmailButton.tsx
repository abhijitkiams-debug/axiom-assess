"use client";
import { useState } from "react";
import { ActionButton } from "./forms";
import { sendTestEmail, type ActionResult } from "@/app/console/actions";

/** Sends a test message to the signed-in Super Admin's own address using the saved SMTP settings. */
export default function SendTestEmailButton() {
  const [r, setR] = useState<ActionResult>();
  return (
    <div className="mt-3 space-y-2">
      <ActionButton action={sendTestEmail} onResult={(x) => setR(x as ActionResult)}>Send test email</ActionButton>
      {r?.error && <p role="alert" className="text-xs text-rose-700">{r.error}</p>}
      {r?.message && <p role="status" className="text-xs text-emerald-800">{r.message}</p>}
    </div>
  );
}
