"use client";
import { useState } from "react";
import { ActionButton } from "./forms";
import type { ActionResult } from "@/app/console/actions";

export default function ResetPasswordButton({ action }: { action: () => Promise<ActionResult> }) {
  const [msg, setMsg] = useState("");
  return (
    <span className="inline-flex items-center gap-2">
      <ActionButton action={action} confirm="Generate a new temporary password for this user?" onResult={(r) => setMsg((r as ActionResult)?.message ?? (r as ActionResult)?.error ?? "")}>Reset password</ActionButton>
      {msg && <span className="max-w-[260px] select-all break-all rounded bg-emerald-50 px-2 py-1 font-mono text-[11px] text-emerald-800">{msg}</span>}
    </span>
  );
}
