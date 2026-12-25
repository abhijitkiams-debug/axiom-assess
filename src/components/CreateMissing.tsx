"use client";
import { useState } from "react";

/** Sets every word still without a match to "Create it", for HR to look over before saving. */
export default function CreateMissing() {
  const [said, setSaid] = useState("");
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        className="btn-outline btn-sm"
        onClick={(e) => {
          const empty = [...e.currentTarget.form!.querySelectorAll("select")].filter((s) => !s.value);
          const can = empty.filter((s) => [...s.options].some((o) => o.value === "new"));
          for (const s of can) s.value = "new";
          const left = empty.length - can.length;
          setSaid(`${can.length} set to create when you confirm the import.${left ? ` ${left} still ${left === 1 ? "needs" : "need"} your choice, or those rows are skipped.` : ""}`);
          empty.find((s) => !s.value)?.focus();
        }}
      >
        Create all that are missing
      </button>
      <span role="status" className="text-xs text-ink-500">{said}</span>
    </div>
  );
}
