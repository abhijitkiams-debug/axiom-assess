"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { HIRING_ROLES, isId } from "@/lib/access";
import { audit, requireRole } from "@/lib/auth";
import { nextVariant, parseRetestUntil, REPLACEABLE } from "@/lib/retest";
import type { ActionResult } from "./actions";

const schema = z.object({
  assessmentId: z.string().refine(isId),
  userIds: z.array(z.string().refine(isId)).min(1, "Select at least one candidate.").max(5000),
  openUntil: z.string().max(40),
});

/**
 * retest FR-003, FR-006, FR-007, FR-008: let students take a test again until openUntil.
 * The current attempt is kept as history (replacedAt); students mid-test are skipped (BR-003).
 * shortcut: a student the test isn't set for gets a Retest row that does nothing (canTake still refuses them at start).
 */
export async function allowRetest(input: unknown): Promise<ActionResult> {
  const u = await requireRole(...HIRING_ROLES);
  const p = schema.safeParse(input);
  if (!p.success) return { error: p.error.issues[0]?.message ?? "That didn’t work. Reload the page and try again." };
  const until = parseRetestUntil(p.data.openUntil);
  if ("error" in until) return { error: until.error };
  const { assessmentId } = p.data;
  const a = await prisma.assessment.findUnique({ where: { id: assessmentId }, select: { kind: true } });
  if (!a) return { error: "Assessment not found." };
  const students = await prisma.user.findMany({
    where: { id: { in: [...new Set(p.data.userIds)] }, role: "CANDIDATE" },
    select: { id: true, attempts: { where: { assessmentId, replacedAt: null }, select: { id: true, status: true } }, dsaVariant: { select: { variant: true } } },
  });
  const now = new Date();
  const granted: string[] = [];
  let midTest = 0;
  for (const s of students) {
    const cur = s.attempts[0];
    if (cur?.status === "IN_PROGRESS") { midTest++; continue; }
    await prisma.$transaction(async (tx) => {
      // Two admins at once: only the first marks the attempt replaced (the where requires replacedAt null); the later deadline wins.
      if (cur && (REPLACEABLE as readonly string[]).includes(cur.status)) await tx.attempt.updateMany({ where: { id: cur.id, replacedAt: null, status: { not: "IN_PROGRESS" } }, data: { replacedAt: now } });
      // Spec edge case: the later deadline wins (a stale page or a second admin can't shorten it).
      const had = await tx.retest.findUnique({ where: { assessmentId_userId: { assessmentId, userId: s.id } }, select: { openUntil: true } });
      const openUntil = had && had.openUntil > until.ok ? had.openUntil : until.ok;
      await tx.retest.upsert({
        where: { assessmentId_userId: { assessmentId, userId: s.id } },
        create: { assessmentId, userId: s.id, openUntil, grantedById: u.id },
        update: { openUntil, grantedById: u.id },
      });
      // FR-007: a DSA + LLD re-test after a taken paper draws from the next variant.
      if (a.kind === "DSA_LLD" && cur && s.dsaVariant) await tx.candidateVariant.update({ where: { userId: s.id }, data: { variant: nextVariant(s.dsaVariant.variant) } });
    });
    granted.push(s.id);
  }
  const notStudents = new Set(p.data.userIds).size - students.length;
  await audit(u.id, "retest.allow", "assessment", assessmentId, { userIds: granted, openUntil: until.ok.toISOString(), skippedMidTest: midTest });
  revalidatePath(`/console/assessments/${assessmentId}`);
  const parts = [`Re-test allowed for ${granted.length} student${granted.length === 1 ? "" : "s"}.`];
  if (midTest) parts.push(`${midTest} skipped: mid-test right now.`);
  if (notStudents > 0) parts.push(`${notStudents} not found.`);
  return { ok: true, message: parts.join(" "), data: { granted: granted.length, skipped: midTest + Math.max(0, notStudents) } };
}
