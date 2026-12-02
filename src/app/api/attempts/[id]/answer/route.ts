import { NextResponse } from "next/server";
import { z } from "zod";
import { ended, ownAttempt } from "@/lib/attempt-api";
import { saveAnswer } from "@/lib/engine/attempt";

const Body = z.object({
  qid: z.string().min(1).max(40),
  optionId: z.string().max(4).nullable(),
  flagged: z.boolean().optional(),
  ms: z.number().int().nonnegative().optional(),
  index: z.number().int().nonnegative().max(500).optional(),
});

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const r = await ownAttempt(params.id);
  if ("error" in r) return r.error;
  if (r.attempt.status !== "IN_PROGRESS") return ended(r.attempt.status);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  try {
    await saveAnswer(r.attempt, parsed.data.qid, parsed.data.optionId, parsed.data.flagged, parsed.data.ms, parsed.data.index);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Save failed" }, { status: 400 });
  }
  return NextResponse.json({ ok: true, serverNow: Date.now() });
}
