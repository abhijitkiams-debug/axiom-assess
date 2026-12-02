import { NextResponse } from "next/server";
import { ownAttempt } from "@/lib/attempt-api";
import { finalizeAttempt } from "@/lib/engine/attempt";

export async function POST(_: Request, { params }: { params: { id: string } }) {
  const r = await ownAttempt(params.id);
  if ("error" in r) return r.error;
  if (r.attempt.status === "IN_PROGRESS") await finalizeAttempt(r.attempt.id, "SUBMITTED");
  return NextResponse.json({ ok: true, redirect: `/me/results/${r.attempt.id}` });
}
