"use client";
import { useState, useTransition } from "react";
import { showPay } from "@/app/console/offer-actions";
import type { Pay } from "@/lib/field/pay";
import { Notice } from "./forms";
import { Facts } from "./ui";

const rupees = (n: number | null, none: string) => (n === null ? none : `₹${n.toLocaleString("en-IN")} a month`);

/** The salary offered, hidden until HR asks. Each opening is written down before it is shown. */
export default function ShowPay({ offerId, versionId }: { offerId: string; versionId: string }) {
  const [pay, setPay] = useState<Pay>(), [error, setError] = useState(""), [pending, start] = useTransition();
  if (pay) return <div role="status"><Facts rows={[["Base", rupees(pay.base, "")], ["Variable", rupees(pay.variable, "")], ["Provident fund", rupees(pay.pf, "None")], ["TDS", rupees(pay.tds, "Not entered")], ["Agency’s fee", pay.fee === null ? "Not entered" : `${pay.fee}%`]]} /></div>;
  return (
    <div className="space-y-3">
      <button type="button" className="btn-outline btn-sm" disabled={pending} onClick={() => start(async () => {
        const r = await showPay(offerId, versionId);
        setError(r?.error ?? "");
        setPay(r?.data as Pay | undefined);
      })}>{pending ? "Opening…" : "Show the salary"}</button>
      <Notice state={error ? { error } : undefined} />
    </div>
  );
}
