import { NextResponse } from "next/server";
import { apiUser } from "@/lib/auth";
import { rateLimit } from "@/lib/ratelimit";
import { LONGEST, search, SHORTEST } from "@/lib/search";

const answer = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });

/** Records, for whoever is signed in: search() asks each list whom they may see. A POST, so that names and emails don't reach the address log. */
export async function POST(req: Request) {
  const u = await apiUser();
  if (!u) return answer({ error: "Sign in first." }, 401);
  const body: unknown = await req.json().catch(() => null), q = body && typeof body === "object" && "q" in body && typeof body.q === "string" ? body.q.trim() : "";
  if (q.length < SHORTEST || q.length > LONGEST) return answer({ error: `Type ${SHORTEST} to ${LONGEST} letters.` }, 400);
  if (!(await rateLimit(`search:${u.id}`, 120, 60_000))) return answer({ error: "Too many searches. Try again in a minute." }, 429);
  return answer({ kinds: await search(u, q) });
}
