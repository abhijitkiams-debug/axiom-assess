import { NextResponse } from "next/server";
import { audit, getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { open, seal } from "@/lib/secrets";
import { exchangeCode, googleConfigured } from "@/lib/google-calendar";
import { CALENDAR_ROLES } from "@/lib/calendar-server";

const back = (q: string) => new NextResponse(null, { status: 303, headers: { Location: `/account/calendar?${q}`, "cache-control": "no-store" } });

export async function GET(req: Request) {
  const u = await getSession();
  if (!u || u.mustChangePassword || !(CALENDAR_ROLES as readonly string[]).includes(u.role)) return new NextResponse(null, { status: 303, headers: { Location: "/login" } });
  const q = new URL(req.url).searchParams;
  const code = q.get("code");
  const state = q.get("state");
  if (!googleConfigured() || !code || !state || q.get("error")) return back("error=1");
  try {
    open(state, "google-oauth", { actorId: u.id }); // throws on forged, expired or another user's state
    const { refreshToken, email } = await exchangeCode(code);
    const refreshTokenEnc = seal(refreshToken, "google-refresh", { actorId: u.id });
    await prisma.calendarConnection.upsert({
      where: { userId: u.id },
      create: { userId: u.id, googleEmail: email, refreshTokenEnc },
      update: { googleEmail: email, refreshTokenEnc, connectedAt: new Date(), revokedAt: null },
    });
    await audit(u.id, "calendar.connect", "user", u.id, { googleEmail: email });
    return back("connected=1");
  } catch (e) {
    console.error("google oauth callback failed:", e instanceof Error ? e.message : "unknown"); // message only: never tokens
    return back("error=1");
  }
}
