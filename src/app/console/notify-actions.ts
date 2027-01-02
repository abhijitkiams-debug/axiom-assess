"use server";
// notify-students: HR's "Email students" buttons. The server recomputes who gets each email (business rule 2).
import { prisma } from "@/lib/db";
import { HIRING_ROLES, isId } from "@/lib/access";
import { mayChangeTest, mayRunDrive } from "@/lib/access-server";
import { audit, requireAccess, requireRole } from "@/lib/auth";
import { getBaseUrl } from "@/lib/settings";
import { ENTRY } from "@/lib/drive-access";
import { windowState } from "@/lib/engine/attempt";
import { buildNextRoundEmail, buildTestOpenEmail, notifyBatchKey } from "@/lib/notify";
import { notStartedWhere, roundStudentWhere, sendToStudents } from "@/lib/notify-server";
import type { ActionResult } from "./actions";

const pick = { id: true, name: true, email: true, collegeId: true } as const;

/** AC-1: assigned candidates who haven't started an open test get its link and closing time. */
export async function notifyTestOpen(assessmentId: string): Promise<ActionResult> {
  const u = await requireAccess("TESTS", "MANAGE", ...HIRING_ROLES);
  if (!isId(assessmentId) || !(await mayChangeTest(u, assessmentId))) return { error: "Test not found." };
  const a = await prisma.assessment.findUnique({ where: { id: assessmentId }, select: { id: true, title: true, startsAt: true, endsAt: true } });
  if (!a) return { error: "Test not found." };
  const state = windowState(a);
  if (state !== "open") return { error: state === "upcoming" ? "This test isn't open yet. Email candidates once it opens." : "This test has closed, so there's nothing to tell candidates." };
  const students = await prisma.user.findMany({ where: await notStartedWhere(a.id), select: pick, take: 5000 });
  const base = await getBaseUrl();
  const r = await sendToStudents(u.id, students, "test-open", notifyBatchKey("test-open", a.id), (s) => buildTestOpenEmail(s, a, a.endsAt, base));
  await audit(u.id, "notify.test-open", "assessment", a.id, { candidates: students.length, ...("error" in r ? { error: true } : { failed: r.failed }) });
  return "error" in r ? { error: r.error } : { ok: r.ok, message: r.message };
}

/** AC-2: candidates moved on to a drive round hear they're in, with the test link for a test round. */
export async function notifyNextRound(roundId: string): Promise<ActionResult> {
  const u = await requireRole(...HIRING_ROLES, "STAFF"); // mayRunDrive asks the module
  if (!isId(roundId)) return { error: "Round not found." };
  const r = await prisma.driveRound.findUnique({ where: { id: roundId }, select: { id: true, order: true, title: true, kind: true, assessmentId: true, drive: { select: { id: true, title: true, ...ENTRY } } } });
  if (!r || !(await mayRunDrive(u, r.drive.id))) return { error: "Round not found." };
  const students = await prisma.user.findMany({ where: roundStudentWhere(r), select: pick, take: 5000 });
  const base = await getBaseUrl();
  const res = await sendToStudents(u.id, students, "next-round", notifyBatchKey("next-round", r.id), (s) =>
    buildNextRoundEmail(s, { driveTitle: r.drive.title, order: r.order, title: r.title, assessmentId: r.kind === "TEST" ? r.assessmentId : null }, base));
  await audit(u.id, "notify.next-round", "drive-round", r.id, { candidates: students.length, ...("error" in res ? { error: true } : { failed: res.failed }) });
  return "error" in res ? { error: res.error } : { ok: res.ok, message: res.message };
}
