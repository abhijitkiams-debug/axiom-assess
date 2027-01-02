import { NextResponse } from "next/server";
import type { Answer } from "@/lib/openings/apply";

/** For the public uploads. The middleware leaves them out, so its check of the sender is here too. */
export async function respond(req: Request, work: (req: Request) => Promise<Answer>) {
  const origin = req.headers.get("origin");
  if (origin && (!URL.canParse(origin) || new URL(origin).host !== req.headers.get("host"))) return NextResponse.json({ error: "Cross-origin request blocked" }, { status: 403 });
  const r = await work(req);
  if ("link" in r) return NextResponse.json(r, { headers: { "cache-control": "no-store" } });
  const { status, ...said } = r;
  return NextResponse.json(said, { status, headers: { "cache-control": "no-store" } });
}
