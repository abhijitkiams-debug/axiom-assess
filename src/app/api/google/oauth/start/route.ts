import { randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { seal } from "@/lib/secrets";
import { authUrl, googleConfigured } from "@/lib/google-calendar";
import { CALENDAR_ROLES } from "@/lib/calendar-server";

// Relative Location: behind the proxy the request URL is the container's own address.
const back = (q: string) => new NextResponse(null, { status: 303, headers: { Location: `/account/calendar?${q}`, "cache-control": "no-store" } });

export async function GET() {
  const u = await getSession();
  if (!u || u.mustChangePassword || !(CALENDAR_ROLES as readonly string[]).includes(u.role)) return new NextResponse(null, { status: 303, headers: { Location: "/login" } });
  if (!googleConfigured()) return back("error=1");
  // State is sealed, expires in 10 minutes and is bound to this user: a forged or swapped callback fails to open it.
  const state = seal({ n: randomBytes(16).toString("hex") }, "google-oauth", { ttlSec: 600, actorId: u.id });
  return new NextResponse(null, { status: 303, headers: { Location: authUrl(state), "cache-control": "no-store" } });
}
