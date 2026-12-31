"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { HIRING_ROLES, isHiringAdmin, isId, isTeamRole,staffChangeAllowed } from "@/lib/access";
import { loadCandidateView, teamAssessmentIds } from "@/lib/access-server";
import { canDeleteComment, canEditComment, COMMENT_MAX } from "@/lib/comments";
import { rateLimit } from "@/lib/ratelimit";
import { audit, hashPassword, requireRole } from "@/lib/auth";
import { lastingAdmins, peopleWrite } from "@/lib/people/changes";
import type { Role } from "@/lib/session";
import { generatePassword, isUniqueViolation } from "@/lib/students";
import type { ActionResult } from "./actions";

const STAFF_ROLES = ["SUPER_ADMIN", "HR", "INTERVIEWER", "VIEWER", "COLLEGE_ADMIN", "RECRUITER"] as const;
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const staffRole = (v: string) => (STAFF_ROLES as readonly string[]).includes(v) ? (v as Role) : null;

export async function createStaffUser(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireRole("SUPER_ADMIN");
  const email = str(f, "email").toLowerCase();
  const name = str(f, "name");
  const role = staffRole(str(f, "role"));
  if (!role) return { error: "Choose a role." };
  const collegeId = role === "COLLEGE_ADMIN" ? str(f, "collegeId") : null;
  if (!z.string().email().safeParse(email).success || name.length < 2) return { error: "Enter a name of at least 2 characters and a valid email." };
  if (role === "COLLEGE_ADMIN" && !(collegeId && (await prisma.college.findFirst({ where: { id: collegeId, active: true } })))) return { error: "Choose an active college." };
  // Someone who already signs in as an employee has one account, and it takes the role.
  const employee = await prisma.user.findFirst({ where: { email, role: "EMPLOYEE" }, select: { id: true, active: true } });
  if (employee && !employee.active) return { error: "They are an employee whose sign-in is stopped. Switch it on again from their record first." };
  if (employee) return changeStaffRole(employee.id, role, collegeId ?? undefined);
  const pw = str(f, "password") || generatePassword();
  if (pw.length < 8) return { error: "Password must be at least 8 characters." };
  try {
    const created = await prisma.user.create({ data: { email, name, role, collegeId, passwordHash: await hashPassword(pw), mustChangePassword: !str(f, "password") } });
    await audit(u.id, "staff.create", "user", created.id, { role, collegeId });
  } catch (e) {
    if (isUniqueViolation(e)) return { error: "A user with that email already exists." };
    throw e;
  }
  revalidatePath("/console/admins");
  return { ok: true, message: `User created. Temporary password: ${pw}` };
}

/** Count, guard and write in one turn, shared with saves to employees: a role change and someone's last day cannot remove the last two admins together. */
async function guardedUpdate(
  actor: { id: string },
  userId: string,
  change: { role?: Role; active?: boolean },
  collegeId: string | undefined,
): Promise<{ error: string } | { from: Role; collegeId: string | null; removed: number; password?: string }> {
  const password = generatePassword();
  const passwordHash = change.role ? await hashPassword(password) : "";
  return peopleWrite(async (tx) => {
    const target = await tx.user.findUnique({ where: { id: userId }, include: { employee: { select: { id: true } } } });
    if (!target) return { error: "This user no longer exists. Reload the page." };
    // Themselves, and every other admin who is not about to leave (BR-1).
    const refusal = staffChangeAllowed(actor, target, change, 1 + (await lastingAdmins(tx, userId)));
    if (refusal) return { error: refusal };
    if (change.role === "EMPLOYEE" && !target.employee) return { error: "Only someone linked to an employee record can be an employee and nothing more." };
    let newCollege = target.collegeId;
    if (change.role !== undefined) {
      newCollege = change.role === "COLLEGE_ADMIN" ? collegeId || target.collegeId : null;
      if (change.role === "COLLEGE_ADMIN" && !(newCollege && (await tx.college.findFirst({ where: { id: newCollege, active: true } })))) return { error: "Choose an active college." };
    }
    // HR hands out employees' passwords, so one of those must not open an account that can now do more.
    const promoted = target.role === "EMPLOYEE" && change.role !== undefined && change.role !== "EMPLOYEE";
    await tx.user.update({ where: { id: userId }, data: { ...change, collegeId: newCollege, ...(promoted && { passwordHash, mustChangePassword: true, passwordChangedAt: new Date() }) } });
    // Leaving a team role ends every team membership (DATA_MODEL: AssessmentMember.userId is a team-role user).
    const leavesTeam = change.role !== undefined && isTeamRole(target) && !isTeamRole({ role: change.role });
    const removed = leavesTeam ? (await tx.assessmentMember.deleteMany({ where: { userId } })).count : 0;
    // Employee access goes with the HR role, so it never comes back on its own.
    if (change.role !== undefined && change.role !== "HR") await tx.employeeAccess.deleteMany({ where: { userId } });
    return { from: target.role, collegeId: newCollege, removed, ...(promoted && { password }) };
  });
}

export async function changeStaffRole(userId: string, role: Role, collegeId?: string): Promise<ActionResult> {
  const u = await requireRole("SUPER_ADMIN");
  if (!isId(userId) || typeof role !== "string" || !(staffRole(role) || role === "EMPLOYEE")) return { error: "Choose a staff role." };
  if (collegeId !== undefined && !isId(collegeId)) return { error: "Choose an active college." };
  const r = await guardedUpdate(u, userId, { role }, collegeId);
  if ("error" in r) return { error: r.error };
  await audit(u.id, "staff.role", "user", userId, { from: r.from, to: role, collegeId: r.collegeId, ...(r.removed ? { teamMembershipsRemoved: r.removed } : {}) });
  revalidatePath("/console/admins");
  return { ok: true, message: r.password ? `They already sign in as an employee. That account now has this role, and a new password.\nTemporary password: ${r.password}` : "Role updated." };
}

/** Form adapter for the per-row role select on the Users page. */
export async function changeStaffRoleForm(_: ActionResult, f: FormData): Promise<ActionResult> {
  const role = str(f, "role") as Role; // checked there
  return changeStaffRole(str(f, "userId"), role, str(f, "collegeId") || undefined);
}

export async function addTeamMember(assessmentId: string, userId: string): Promise<ActionResult> {
  const u = await requireRole(...HIRING_ROLES);
  if (!isId(assessmentId) || !isId(userId)) return { error: "Assessment not found." };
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
  const u = await requireRole(...HIRING_ROLES);
  if (!isId(assessmentId) || !isId(userId)) return { error: "They’re not on this team. Reload the page." };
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
  const u = await requireRole(...COMMENT_ROLES);
  let candidateId: string | null = str(f, "candidateId") || null;
  let applicationId = str(f, "applicationId") || null;
  if (applicationId) {
    const a = isHiringAdmin(u) && isId(applicationId) ? await prisma.application.findUnique({ where: { id: applicationId }, select: { userId: true } }) : null;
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
  // About an application, before the person has an account: HR only.
  return c && (c.candidateId ? (await loadCandidateView(u, c.candidateId)) === "full" : isHiringAdmin(u)) ? c : null;
}

export async function editComment(commentId: string, text: string): Promise<ActionResult> {
  const u = await requireRole(...COMMENT_ROLES);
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
  const u = await requireRole(...COMMENT_ROLES);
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
  const r = await guardedUpdate(u, userId, { active }, undefined);
  if ("error" in r) return { error: r.error };
  await audit(u.id, "staff.active", "user", userId, { active });
  revalidatePath("/console/admins");
  return { ok: true, message: active ? "User activated." : "User deactivated." };
}
