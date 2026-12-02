import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { audit, checkPassword, startSession } from "@/lib/auth";
import { homeFor } from "@/lib/session";
import { rateLimit } from "@/lib/ratelimit";

const Body = z.object({ email: z.string().email().max(200), password: z.string().min(1).max(200) });

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter a valid email and password." }, { status: 400 });
  const email = parsed.data.email.toLowerCase();
  if (!rateLimit(`login:${ip}`, 20, 60_000) || !rateLimit(`login:${email}`, 8, 60_000)) {
    return NextResponse.json({ error: "Too many attempts. Please wait a minute and try again." }, { status: 429 });
  }
  const user = await prisma.user.findUnique({ where: { email } });
  // constant-ish time: always run a bcrypt compare
  const ok = await checkPassword(parsed.data.password, user?.passwordHash ?? "$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinva");
  if (!user || !ok || !user.active) {
    return NextResponse.json({ error: "Incorrect email or password." }, { status: 401 });
  }
  await startSession({ id: user.id, role: user.role, name: user.name, email: user.email, collegeId: user.collegeId });
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await audit(user.id, "login", "user", user.id, { ip });
  return NextResponse.json({ redirect: user.mustChangePassword ? "/account/password" : homeFor(user.role) });
}
