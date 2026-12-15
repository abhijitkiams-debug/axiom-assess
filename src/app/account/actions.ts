"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { audit, checkPassword, getSession, hashPassword, signedOut, startSession } from "@/lib/auth";
import { homeFor } from "@/lib/session";
import { rateLimit } from "@/lib/ratelimit";
import type { ActionResult } from "@/app/console/actions";

export async function changePassword(_: ActionResult, f: FormData): Promise<ActionResult> {
  const s = await getSession();
  if (!s) signedOut();
  if (!await rateLimit(`pw:${s.id}`, 8, 60_000)) return { error: "Too many tries. Wait a minute, then try again." };
  const current = String(f.get("current") ?? "");
  const next = String(f.get("next") ?? "");
  const confirm = String(f.get("confirm") ?? "");
  const user = await prisma.user.findUniqueOrThrow({ where: { id: s.id } });
  if (!(await checkPassword(current, user.passwordHash))) return { error: "Your current password is incorrect." };
  if (next.length < 10) return { error: "Use at least 10 characters for your new password." };
  if (!/[A-Za-z]/.test(next) || !/[0-9]/.test(next)) return { error: "Include at least one letter and one number." };
  if (next !== confirm) return { error: "The new passwords don't match." };
  if (next === current) return { error: "Choose a password different from your current one." };
  await prisma.user.update({ where: { id: s.id }, data: { passwordHash: await hashPassword(next), mustChangePassword: false, passwordChangedAt: new Date() } });
  await startSession(s); // other sessions end; this one gets a fresh token
  await audit(s.id, "change-password", "user", s.id);
  redirect(homeFor(s.role));
}
