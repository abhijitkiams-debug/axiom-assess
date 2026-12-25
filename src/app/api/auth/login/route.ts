import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma, runAs } from "@/lib/db";
import { audit, checkPassword, startSession } from "@/lib/auth";
import { homeFor, OUR_COMPANY } from "@/lib/session";
import { hasOpenDsa } from "@/lib/engine/attempt";
import { ensureVariant } from "@/lib/engine/dsa-server";
import { rateLimit, rateLimitRefund } from "@/lib/ratelimit";
import { parseIdentifier } from "@/lib/identifier";
import { clientIp } from "@/lib/client-ip";
import { companyToday } from "@/lib/people/access";
import { hasLeft } from "@/lib/people/fields";

const Body = z.object({ identifier: z.string().trim().min(1).max(200), password: z.string().min(1).max(200) });

function tooMany() {
  return NextResponse.json({ error: "Too many attempts. Please wait a minute and try again." }, { status: 429 });
}

// This address signs in to our company, whatever session the browser already holds (hrms-foundation D6).
export async function POST(req: Request) {
  return runAs(OUR_COMPANY, () => signIn(req));
}

async function signIn(req: Request) {
  const ip = clientIp(req.headers) || "local";
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter your email or login ID and password." }, { status: 400 });
  const id = parseIdentifier(parsed.data.identifier);
  const key = "email" in id ? id.email : id.loginId;
  // Per-IP counts every attempt; separate namespace from the account bucket.
  if (!await rateLimit(`login-ip:${ip}`, 20, 60_000)) return tooMany();
  const user = await prisma.user.findFirst({ where: id, include: { employee: { select: { periods: { select: { joinedOn: true, lastDay: true } } } } } }); // unique within the company
  // One bucket per account (email and login ID share it); unknown identifiers get their own so a 429 reveals nothing.
  const acct = `login-acct:${user ? `u:${user.id}` : `n:${key}`}`;
  // Count before the (slow) compare so parallel requests cannot all pass; refunded on success.
  if (!await rateLimit(acct, 8, 60_000)) return tooMany();
  // constant-ish time: always run a bcrypt compare
  const ok = await checkPassword(parsed.data.password, user?.passwordHash ?? "$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinva");
  if (!user || !ok || !user.active || (user.employee && hasLeft(user.employee.periods, await companyToday()))) {
    return NextResponse.json({ error: "That login ID or password isn't right. Check both and try again." }, { status: 401 });
  }
  await rateLimitRefund(acct); // a correct password does not use up the budget
  await startSession({ id: user.id, role: user.role, name: user.name, email: user.email, loginId: user.loginId, collegeId: user.collegeId, companyId: user.companyId });
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await audit(user.id, "login", "user", user.id, { ip });
  // DSA + LLD: fix the candidate's variant at login once such a test is open to them (dsa-lld FR-3). Never blocks the login.
  if (user.role === "CANDIDATE") {
    try {
      if (await hasOpenDsa(user.id)) await ensureVariant(user.id);
    } catch (e) {
      console.error("[dsa] variant at login failed; it will be set when the test opens", e);
    }
  }
  return NextResponse.json({ redirect: user.mustChangePassword ? "/account/password" : homeFor(user.role) });
}
