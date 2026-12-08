import { NextResponse } from "next/server";
import { z } from "zod";
import { MAX_SNAPSHOT, SNAPSHOT_RE, ended, ownAttempt } from "@/lib/attempt-api";
import { logEvent } from "@/lib/engine/attempt";
import { EVENT_RULES, STRIKE_TYPES } from "@/lib/engine/config";
import { rateLimit } from "@/lib/ratelimit";

const Body = z.object({
  type: z.string().refine((t) => t in EVENT_RULES && t !== "IDENTITY" && t !== "RESUMED"),
  message: z.string().max(300).optional(),
  snapshot: z.string().max(MAX_SNAPSHOT).regex(SNAPSHOT_RE).nullable().optional(),
});

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const r = await ownAttempt(params.id);
  if ("error" in r) return r.error;
  if (r.attempt.status !== "IN_PROGRESS") return ended(r.attempt.status);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid event" }, { status: 400 });
  // Strikes (tab switch, split screen) are never throttled: a dropped one would let a candidate dodge the limit.
  if (!STRIKE_TYPES.has(parsed.data.type) && !await rateLimit(`ev:${r.attempt.id}`, 40, 60_000)) return NextResponse.json({ ok: true, throttled: true });
  const res = await logEvent(r.attempt.id, parsed.data.type, parsed.data.message, parsed.data.snapshot ?? null);
  return NextResponse.json(res);
}
