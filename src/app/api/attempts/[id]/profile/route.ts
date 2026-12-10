import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { ownAttempt } from "@/lib/attempt-api";
import { cognitiveProfile } from "@/lib/ai";
import { rateLimit } from "@/lib/ratelimit";

export async function POST(_: Request, { params }: { params: { id: string } }) {
  const r = await ownAttempt(params.id);
  if ("error" in r) return r.error;
  const a = await prisma.attempt.findUnique({ where: { id: r.attempt.id }, include: { assessment: { select: { resultsPublished: true } } } });
  if (!a || a.replacedAt || !a.assessment.resultsPublished || !["SUBMITTED", "AUTO_SUBMITTED"].includes(a.status) || a.iq === null) return NextResponse.json({ error: "Results not available" }, { status: 403 });
  if (a.aiProfile) return NextResponse.json({ profile: a.aiProfile });
  if (!await rateLimit(`profile:${a.id}`, 3, 60_000)) return NextResponse.json({ error: "Please wait" }, { status: 429 });
  const text = await cognitiveProfile(r.user.name, a.iq, a.accuracy ?? 0, (a.categoryScores ?? {}) as Record<string, { correct: number; total: number; accuracy: number }>);
  await prisma.attempt.update({ where: { id: a.id }, data: { aiProfile: text } });
  return NextResponse.json({ profile: text });
}
