"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { HIRING_ROLES, isId, isTeamRole, staffChangeAllowed } from "@/lib/access";
import { loadCandidateView, mayChangeTest, teamAssessmentIds } from "@/lib/access-server";
import { canDeleteComment, canEditComment, COMMENT_MAX } from "@/lib/comments";
import { rateLimit } from "@/lib/ratelimit";
import { audit, requireAccess, requireRole } from "@/lib/auth";
import { reachesApplications } from "@/lib/openings/reach";
import { lastingAdmins, peopleWrite } from "@/lib/people/changes";
import type { ActionResult } from "./actions";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function addTeamMember(assessmentId: string, userId: string): Promise<ActionResult> {
  const u = await requireAccess("TESTS", "MANAGE", ...HIRING_ROLES);
  if (!isId(assessmentId) || !isId(userId) || !(await mayChangeTest(u, assessmentId))) return { error: "Assessment not found." };
  if (!(await prisma.assessment.findUnique({ where: { id: assessmentId }, select: { id: true } }))) return { error: "Assessment not found." };
  const target = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, active: true } });
  if (!target || !target.active || !isTeamRole(target)) return { error: "Choose an active Interviewer or Viewer." };
  await prisma.assessmentMember.upsert({
    where: { assessmentId_userId: { assessmentId, userId } },
    create: { assessmentId, userId, addedById: u.id },
    update: {},
  });
  await audit(u.id, "team.add", "assessment", assessmentId, { assessmentId, userId });
  revalidatePath(`/console/assessments/${assessmentId}`);
  return { ok: true, message: "Added to the team." };
}

/** Form adapter for the add form on the Team tab. */
export async function addTeamMemberForm(_: ActionResult, f: FormData): Promise<ActionResult> {
  return addTeamMember(str(f, "assessmentId"), str(f, "userId"));
}

export async function removeTeamMember(assessmentId: string, userId: string): Promise<ActionResult> {
  const u = await requireAccess("TESTS", "MANAGE", ...HIRING_ROLES);
  if (!isId(assessmentId) || !isId(userId) || !(await mayChangeTest(u, assessmentId))) return { error: "They’re not on this team. Reload the page." };
  const { count } = await prisma.assessmentMember.deleteMany({ where: { assessmentId, userId } });
  if (count === 0) return { error: "They’re not on this team. Reload the page." };
  await audit(u.id, "team.remove", "assessment", assessmentId, { assessmentId, userId });
  revalidatePath(`/console/assessments/${assessmentId}`);
  return { ok: true, message: "Removed from the team." };
}

const COMMENT_ROLES = ["SUPER_ADMIN", "HR", "INTERVIEWER", "VIEWER"] as const;

function commentText(raw: string): { text: string } | { error: string } {
  const text = raw.trim();
  return text.length < 1 || text.length > COMMENT_MAX ? { error: `Comment must be 1–${COMMENT_MAX} characters.` } : { text };
}

export async function addComment(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireAccess("CANDIDATES", "MANAGE", ...COMMENT_ROLES);
  let candidateId: string | null = str(f, "candidateId") || null;
  let applicationId = str(f, "applicationId") || null;
  if (applicationId) {
    const a = isId(applicationId) && (await reachesApplications(u, [applicationId])) ? await prisma.application.findUnique({ where: { id: applicationId }, select: { userId: true } }) : null;
    if (!a) return { error: "Application not found. Reload the page." };
    [candidateId, applicationId] = [a.userId, a.userId ? null : applicationId]; // moved in since: it belongs with the rest, on their candidate page
  }
  if (!applicationId && (!candidateId || (await loadCandidateView(u, candidateId)) !== "full")) return { error: "Candidate not found." };
  const t = commentText(String(f.get("text") ?? ""));
  if ("error" in t) return t;
  const attemptId = (candidateId && str(f, "attemptId")) || null;
  if (attemptId) {
    const at = await prisma.attempt.findUnique({ where: { id: attemptId }, select: { candidateId: true, assessmentId: true } });
    if (!at || at.candidateId !== candidateId) return { error: "Attempt not found." };
    if (isTeamRole(u) && !(await teamAssessmentIds(u.id)).includes(at.assessmentId)) return { error: "Attempt not found." };
  }
  if (!await rateLimit(`comment:${u.id}`, 30, 60_000)) return { error: "Too many comments. Try again in a minute." };
  const c = await prisma.comment.create({ data: { candidateId, applicationId, authorId: u.id, attemptId, text: t.text }, select: { id: true } });
  await audit(u.id, "comment.add", "comment", c.id, { candidateId, applicationId, attemptId }); // ids only, never the text (BR-006)
  showComments({ candidateId, attemptId });
  return { ok: true, message: "Comment added." };
}

/** Every page a comment is on, an applicant's included. */
function showComments(c: { candidateId: string | null; attemptId: string | null }) {
  revalidatePath("/console/openings", "layout");
  if (c.candidateId) revalidatePath(`/console/candidates/${c.candidateId}`);
  if (c.attemptId) revalidatePath(`/console/attempts/${c.attemptId}`);
}

/** Loads a live comment and re-checks visibility server-side; client-sent ids are never trusted. */
async function ownedComment(u: Parameters<typeof loadCandidateView>[0], commentId: string) {
  const c = await prisma.comment.findFirst({ where: { id: commentId, deletedAt: null }, select: { id: true, candidateId: true, applicationId: true, authorId: true, attemptId: true, createdAt: true, deletedAt: true } });
  // About an application, before the person has an account: HR, and whoever reaches the job.
  return c && (c.candidateId ? (await loadCandidateView(u, c.candidateId)) === "full" : await reachesApplications(u, [c.applicationId!])) ? c : null;
}

export async function editComment(commentId: string, text: string): Promise<ActionResult> {
  const u = await requireAccess("CANDIDATES", "MANAGE", ...COMMENT_ROLES);
  if (!isId(commentId) || typeof text !== "string") return { error: "Comment not found." };
  const c = await ownedComment(u, commentId);
  if (!c) return { error: "Comment not found." };
  if (!canEditComment(c, u, new Date())) return { error: "This comment can no longer be edited." };
  const t = commentText(text);
  if ("error" in t) return t;
  await prisma.comment.update({ where: { id: c.id }, data: { text: t.text, editedAt: new Date() } });
  await audit(u.id, "comment.edit", "comment", c.id, { candidateId: c.candidateId, applicationId: c.applicationId, attemptId: c.attemptId });
  showComments(c);
  return { ok: true, message: "Comment updated." };
}

export async function deleteComment(commentId: string): Promise<ActionResult> {
  const u = await requireAccess("CANDIDATES", "MANAGE", ...COMMENT_ROLES);
  if (!isId(commentId)) return { error: "Comment not found." };
  const c = await ownedComment(u, commentId);
  if (!c) return { error: "Comment not found." };
  if (!canDeleteComment(c, u, new Date())) return { error: "You can’t delete this comment." };
  await prisma.comment.update({ where: { id: c.id }, data: { deletedAt: new Date() } });
  await audit(u.id, "comment.delete", "comment", c.id, { candidateId: c.candidateId, applicationId: c.applicationId, attemptId: c.attemptId });
  showComments(c);
  return { ok: true, message: "Comment deleted." };
}

export async function setUserActive(userId: string, active: boolean): Promise<ActionResult> {
  const u = await requireRole("SUPER_ADMIN");
  if (!isId(userId) || typeof active !== "boolean") return { error: "This user no longer exists. Reload the page." };
  // Count, guard and write in one turn, shared with saves to employees and users, so the last two admins can't go together.
  const refusal = await peopleWrite(async (tx) => {
    const target = await tx.user.findUnique({ where: { id: userId } });
    if (!target) return "This user no longer exists. Reload the page.";
    const no = staffChangeAllowed(u, target, { active }, 1 + (await lastingAdmins(tx, userId))); // themselves, and every other admin who is not about to leave (BR-1)
    if (!no) await tx.user.update({ where: { id: userId }, data: { active } });
    return no;
  });
  if (refusal) return { error: refusal };
  await audit(u.id, "staff.active", "user", userId, { active });
  revalidatePath("/console/admins", "layout");
  return { ok: true, message: active ? "User activated." : "User deactivated." };
}
