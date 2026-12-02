import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { ownAttempt } from "@/lib/attempt-api";

export async function POST(_: Request, { params }: { params: { id: string } }) {
  const r = await ownAttempt(params.id);
  if ("error" in r) return r.error;
  const a = r.attempt;
  if (a.status === "IN_PROGRESS") await prisma.attempt.update({ where: { id: a.id }, data: { lastHeartbeatAt: new Date() } });
  return NextResponse.json({ status: a.status, deadline: a.deadlineAt.getTime(), serverNow: Date.now(), integrity: a.integrityScore, violations: a.violationCount, reason: a.terminationReason });
}
