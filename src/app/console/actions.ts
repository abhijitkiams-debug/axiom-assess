"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { randomBytes } from "crypto";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { audit, hashPassword, requireRole, type SessionUser } from "@/lib/auth";
import { CATEGORIES, type Category, type QOption } from "@/lib/bank/types";
import { validateQuestion } from "@/lib/bank";
import { DEFAULT_PROCTORING, type ProctoringConfig } from "@/lib/engine/config";
import { finalizeAttempt } from "@/lib/engine/attempt";
import { draftQuestions, proctorSummary } from "@/lib/ai";

export type ActionResult = { ok?: boolean; error?: string; message?: string; data?: unknown } | undefined;

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const num = (f: FormData, k: string, d = 0) => {
  const v = Number(f.get(k));
  return Number.isFinite(v) ? v : d;
};
const list = (s: string) => s.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
const tempPassword = () => randomBytes(6).toString("base64url");

async function superOnly() {
  return requireRole("SUPER_ADMIN");
}
async function anyAdmin() {
  return requireRole("SUPER_ADMIN", "COLLEGE_ADMIN");
}

/** College admins may only touch their own college's records. */
function assertCollege(u: SessionUser, collegeId: string | null | undefined) {
  if (u.role === "COLLEGE_ADMIN" && collegeId !== u.collegeId) throw new Error("Forbidden: outside your institution");
}

async function loadAssessmentForEdit(u: SessionUser, id: string) {
  const a = await prisma.assessment.findUnique({ where: { id } });
  if (!a) throw new Error("Assessment not found");
  if (u.role === "COLLEGE_ADMIN" && a.collegeId !== u.collegeId) throw new Error("Forbidden: only the Super Admin can edit platform-wide assessments");
  return a;
}

/* ============================ Colleges ============================ */

export async function saveCollege(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await superOnly();
  const id = str(f, "id");
  const data = {
    name: str(f, "name"),
    code: str(f, "code").toUpperCase(),
    city: str(f, "city") || null,
    departments: list(str(f, "departments")),
    batches: list(str(f, "batches")),
  };
  if (data.name.length < 3 || !/^[A-Z0-9-]{2,12}$/.test(data.code)) return { error: "Name (3+ chars) and a 2–12 character code (letters/digits) are required." };
  try {
    const c = id ? await prisma.college.update({ where: { id }, data }) : await prisma.college.create({ data });
    await audit(u.id, id ? "update" : "create", "college", c.id, data);
  } catch {
    return { error: "A college with that code already exists." };
  }
  revalidatePath("/console/colleges");
  return { ok: true, message: id ? "College updated." : "College created." };
}

export async function toggleCollege(id: string) {
  const u = await superOnly();
  const c = await prisma.college.findUniqueOrThrow({ where: { id } });
  await prisma.college.update({ where: { id }, data: { active: !c.active } });
  await audit(u.id, c.active ? "deactivate" : "activate", "college", id);
  revalidatePath("/console/colleges");
}

/* ============================ Users ============================ */

export async function createAdmin(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await superOnly();
  const email = str(f, "email").toLowerCase();
  const name = str(f, "name");
  const role = str(f, "role") === "SUPER_ADMIN" ? "SUPER_ADMIN" : "COLLEGE_ADMIN";
  const collegeId = role === "COLLEGE_ADMIN" ? str(f, "collegeId") : null;
  if (!z.string().email().safeParse(email).success || name.length < 2) return { error: "Valid name and email are required." };
  if (role === "COLLEGE_ADMIN" && !collegeId) return { error: "Choose the college this admin manages." };
  const pw = str(f, "password") || tempPassword();
  if (pw.length < 8) return { error: "Password must be at least 8 characters." };
  try {
    const created = await prisma.user.create({ data: { email, name, role, collegeId, passwordHash: await hashPassword(pw), mustChangePassword: !str(f, "password") } });
    await audit(u.id, "create", "admin", created.id, { role, collegeId });
  } catch {
    return { error: "A user with that email already exists." };
  }
  revalidatePath("/console/admins");
  return { ok: true, message: `Administrator created. Temporary password: ${pw}` };
}

export async function toggleUser(id: string) {
  const u = await anyAdmin();
  const target = await prisma.user.findUniqueOrThrow({ where: { id } });
  if (target.id === u.id) throw new Error("You cannot deactivate yourself");
  if (u.role === "COLLEGE_ADMIN" && target.role !== "CANDIDATE") throw new Error("Forbidden");
  assertCollege(u, target.collegeId);
  await prisma.user.update({ where: { id }, data: { active: !target.active } });
  await audit(u.id, target.active ? "deactivate" : "activate", "user", id);
  revalidatePath("/console/candidates");
  revalidatePath("/console/admins");
}

export async function resetPassword(id: string): Promise<ActionResult> {
  const u = await anyAdmin();
  const target = await prisma.user.findUniqueOrThrow({ where: { id } });
  if (u.role === "COLLEGE_ADMIN" && target.role !== "CANDIDATE") return { error: "Forbidden" };
  assertCollege(u, target.collegeId);
  const pw = tempPassword();
  await prisma.user.update({ where: { id }, data: { passwordHash: await hashPassword(pw), mustChangePassword: true } });
  await audit(u.id, "reset-password", "user", id);
  return { ok: true, message: `New temporary password for ${target.email}: ${pw}` };
}

const CandidateRow = z.object({
  name: z.string().min(2).max(120),
  email: z.string().email().max(200),
  department: z.string().max(80).optional(),
  batch: z.string().max(40).optional(),
  rollNumber: z.string().max(40).optional(),
});

/**
 * Bulk import from CSV text. Header row required:
 * name,email,department,batch,rollNumber[,password]
 */
export async function importCandidates(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await anyAdmin();
  const collegeId = u.role === "COLLEGE_ADMIN" ? u.collegeId! : str(f, "collegeId");
  if (!collegeId) return { error: "Choose a college." };
  const college = await prisma.college.findUnique({ where: { id: collegeId } });
  if (!college) return { error: "College not found." };
  let text = str(f, "csv");
  const file = f.get("file");
  if (file && typeof file === "object" && "text" in file && (file as File).size > 0) {
    if ((file as File).size > 2_000_000) return { error: "File too large (max 2 MB)." };
    text = await (file as File).text();
  }
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return { error: "Provide a header row and at least one candidate." };
  const header = lines[0].split(",").map((h) => h.trim().toLowerCase());
  const idx = (k: string) => header.indexOf(k.toLowerCase());
  if (idx("name") < 0 || idx("email") < 0) return { error: "Header must include at least: name,email" };
  const parseLine = (l: string) => {
    const out: string[] = [];
    let cur = "", q = false;
    for (const ch of l) {
      if (ch === '"') q = !q;
      else if (ch === "," && !q) { out.push(cur); cur = ""; }
      else cur += ch;
    }
    out.push(cur);
    return out.map((x) => x.trim());
  };
  const errors: string[] = [];
  const rows: (z.infer<typeof CandidateRow> & { password: string; generated: boolean })[] = [];
  const seen = new Set<string>();
  for (let i = 1; i < lines.length && i <= 5000; i++) {
    const cells = parseLine(lines[i]);
    const get = (k: string) => (idx(k) >= 0 ? cells[idx(k)] || undefined : undefined);
    const parsed = CandidateRow.safeParse({ name: get("name"), email: get("email")?.toLowerCase(), department: get("department"), batch: get("batch"), rollNumber: get("rollnumber") });
    if (!parsed.success) { errors.push(`Row ${i + 1}: invalid name or email`); continue; }
    if (seen.has(parsed.data.email)) { errors.push(`Row ${i + 1}: duplicate email in file`); continue; }
    if (parsed.data.department && college.departments.length && !college.departments.includes(parsed.data.department)) { errors.push(`Row ${i + 1}: unknown department “${parsed.data.department}”`); continue; }
    seen.add(parsed.data.email);
    const given = get("password");
    rows.push({ ...parsed.data, password: given && given.length >= 8 ? given : tempPassword(), generated: !(given && given.length >= 8) });
  }
  const existing = new Set((await prisma.user.findMany({ where: { email: { in: rows.map((r) => r.email) } }, select: { email: true } })).map((x) => x.email));
  const fresh = rows.filter((r) => !existing.has(r.email));
  for (const r of rows) if (existing.has(r.email)) errors.push(`${r.email}: already registered (skipped)`);
  const hashed = await Promise.all(fresh.map(async (r) => ({ ...r, hash: await hashPassword(r.password) })));
  await prisma.user.createMany({
    data: hashed.map((r) => ({ name: r.name, email: r.email, department: r.department, batch: r.batch, rollNumber: r.rollNumber, role: "CANDIDATE" as const, collegeId, passwordHash: r.hash, mustChangePassword: r.generated })),
  });
  await audit(u.id, "import", "candidates", collegeId, { created: fresh.length, errors: errors.length });
  revalidatePath("/console/candidates");
  const creds = fresh.filter((r) => r.generated).map((r) => `${r.email},${r.password}`).join("\n");
  return {
    ok: true,
    message: `Imported ${fresh.length} candidate(s).${errors.length ? ` ${errors.length} row(s) skipped.` : ""}`,
    data: { errors: errors.slice(0, 50), credentials: creds ? `email,temporaryPassword\n${creds}` : "" },
  };
}

/* ============================ Assessments ============================ */

export async function saveAssessment(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await anyAdmin();
  const id = str(f, "id");
  const categoryMix: Record<string, number> = {};
  for (const c of CATEGORIES) {
    const w = num(f, `cat_${c}`, 0);
    if (w > 0) categoryMix[c] = Math.min(10, w);
  }
  const difficultyMix: Record<string, number> = {};
  for (const d of [1, 2, 3, 4, 5]) difficultyMix[String(d)] = Math.max(0, Math.min(100, num(f, `diff_${d}`, 0)));
  const proctoring: ProctoringConfig = {
    webcam: f.get("webcam") === "on",
    microphone: f.get("microphone") === "on",
    fullscreen: f.get("fullscreen") === "on",
    identityCheck: f.get("identityCheck") === "on",
    blockCopyPaste: f.get("blockCopyPaste") === "on",
    snapshotIntervalSec: Math.max(0, Math.min(600, num(f, "snapshotIntervalSec", DEFAULT_PROCTORING.snapshotIntervalSec))),
    maxViolations: Math.max(0, Math.min(100, num(f, "maxViolations", DEFAULT_PROCTORING.maxViolations))),
    noiseSensitivity: Math.max(1, Math.min(5, num(f, "noiseSensitivity", 3))),
  };
  const startsAt = new Date(str(f, "startsAt") + ":00+05:30");
  const endsAt = new Date(str(f, "endsAt") + ":00+05:30");
  const data = {
    title: str(f, "title"),
    description: str(f, "description"),
    instructions: str(f, "instructions"),
    durationMinutes: Math.round(num(f, "durationMinutes", 30)),
    questionCount: Math.round(num(f, "questionCount", 30)),
    negativeMarking: Math.max(0, Math.min(1, num(f, "negativeMarking", 0))),
    categoryMix,
    difficultyMix,
    startsAt,
    endsAt,
    certificateEnabled: f.get("certificateEnabled") === "on",
    showReview: f.get("showReview") === "on",
    proctoring: proctoring as unknown as Prisma.InputJsonValue,
  };
  if (data.title.length < 3) return { error: "Title is required." };
  if (data.durationMinutes < 5 || data.durationMinutes > 300) return { error: "Duration must be between 5 and 300 minutes." };
  if (data.questionCount < 5 || data.questionCount > 200) return { error: "Question count must be between 5 and 200." };
  if (!Object.keys(categoryMix).length) return { error: "Select at least one question category." };
  if (!Object.values(difficultyMix).some((v) => v > 0)) return { error: "Difficulty mix needs at least one non-zero level." };
  if (isNaN(startsAt.getTime()) || isNaN(endsAt.getTime()) || endsAt <= startsAt) return { error: "The availability window is invalid (end must be after start)." };
  const available = await prisma.question.count({ where: { active: true, category: { in: Object.keys(categoryMix) as Category[] } } });
  if (available < data.questionCount) return { error: `Only ${available} active questions exist in the selected categories.` };

  let saved;
  if (id) {
    const existing = await loadAssessmentForEdit(u, id);
    const started = await prisma.attempt.count({ where: { assessmentId: id } });
    if (started && (existing.questionCount !== data.questionCount || JSON.stringify(existing.categoryMix) !== JSON.stringify(categoryMix))) {
      return { error: "Candidates have already started this assessment — question count and category mix are locked." };
    }
    saved = await prisma.assessment.update({ where: { id }, data });
  } else {
    saved = await prisma.assessment.create({ data: { ...data, createdById: u.id, collegeId: u.role === "COLLEGE_ADMIN" ? u.collegeId : null } });
    if (u.role === "COLLEGE_ADMIN") await prisma.assessmentAssignment.create({ data: { assessmentId: saved.id, collegeId: u.collegeId! } });
  }
  await audit(u.id, id ? "update" : "create", "assessment", saved.id);
  revalidatePath("/console/assessments");
  if (!id) redirect(`/console/assessments/${saved.id}`);
  revalidatePath(`/console/assessments/${saved.id}`);
  return { ok: true, message: "Assessment saved." };
}

export async function setAssessmentFlag(id: string, flag: "published" | "resultsPublished" | "archived", value: boolean) {
  const u = await anyAdmin();
  const a = await prisma.assessment.findUniqueOrThrow({ where: { id } });
  // College admins can publish results for their own assessments only; platform-wide results are controlled by the Super Admin.
  if (u.role === "COLLEGE_ADMIN" && a.collegeId !== u.collegeId) throw new Error("Forbidden");
  await prisma.assessment.update({ where: { id }, data: { [flag]: value } });
  await audit(u.id, `${flag}:${value}`, "assessment", id);
  revalidatePath(`/console/assessments/${id}`);
  revalidatePath("/console/assessments");
  revalidatePath("/console/results");
}

export async function addAssignment(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await anyAdmin();
  const assessmentId = str(f, "assessmentId");
  const collegeId = u.role === "COLLEGE_ADMIN" ? u.collegeId! : str(f, "collegeId");
  const a = await prisma.assessment.findUniqueOrThrow({ where: { id: assessmentId } });
  if (u.role === "COLLEGE_ADMIN") {
    // A college admin can target departments/batches only for assessments authorised for their college.
    const authorised = a.collegeId === u.collegeId || (await prisma.assessmentAssignment.count({ where: { assessmentId, collegeId: u.collegeId! } })) > 0;
    if (!authorised) return { error: "This assessment is not authorised for your college." };
  }
  const department = str(f, "department");
  const batch = str(f, "batch");
  try {
    await prisma.assessmentAssignment.create({ data: { assessmentId, collegeId, department, batch } });
  } catch {
    return { error: "That assignment already exists." };
  }
  // Narrowing: when a college admin targets a specific dept/batch, remove their college-wide row so only targeted groups see it.
  if (u.role === "COLLEGE_ADMIN" && (department || batch)) {
    await prisma.assessmentAssignment.deleteMany({ where: { assessmentId, collegeId, department: "", batch: "" } });
  }
  await audit(u.id, "assign", "assessment", assessmentId, { collegeId, department, batch });
  revalidatePath(`/console/assessments/${assessmentId}`);
  return { ok: true, message: "Assignment added." };
}

export async function removeAssignment(id: string) {
  const u = await anyAdmin();
  const asg = await prisma.assessmentAssignment.findUniqueOrThrow({ where: { id } });
  assertCollege(u, asg.collegeId);
  await prisma.assessmentAssignment.delete({ where: { id } });
  await audit(u.id, "unassign", "assessment", asg.assessmentId, { collegeId: asg.collegeId });
  revalidatePath(`/console/assessments/${asg.assessmentId}`);
}

/* ============================ Questions ============================ */

export async function saveQuestion(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await superOnly();
  const id = str(f, "id");
  const category = str(f, "category") as Category;
  if (!CATEGORIES.includes(category)) return { error: "Choose a valid category." };
  const difficulty = Math.round(num(f, "difficulty", 3));
  const existing = id ? await prisma.question.findUnique({ where: { id } }) : null;
  const oldOptions = (existing?.options ?? []) as unknown as QOption[];
  const ids = ["a", "b", "c", "d", "e"];
  const options: QOption[] = ids
    .map((oid) => {
      const text = str(f, `opt_${oid}`);
      const prev = oldOptions.find((o) => o.id === oid);
      if (prev?.figure && !text) return { id: oid, figure: prev.figure };
      return text ? { id: oid, text, ...(prev?.figure ? { figure: prev.figure } : {}) } : null;
    })
    .filter(Boolean) as QOption[];
  const q = { stem: str(f, "stem"), options, answer: str(f, "answer"), difficulty };
  const errs = validateQuestion(q);
  if (errs.length) return { error: `Cannot save: ${errs.join(", ")}.` };
  const data = { category, difficulty, stem: q.stem, options: options as unknown as Prisma.InputJsonValue, answer: q.answer, explanation: str(f, "explanation"), tags: list(str(f, "tags")), active: f.get("active") === "on" };
  if (id) {
    await prisma.question.update({ where: { id }, data });
    await audit(u.id, "update", "question", id);
  } else {
    const count = await prisma.question.count({ where: { category } });
    const prefix = { NUMERICAL_SERIES: "NS", ARITHMETIC_REASONING: "QR", LOGICAL_DEDUCTION: "LD", ABSTRACT_MATRIX: "AM", VERBAL_REASONING: "VR", CODING_DECODING: "CD", SPATIAL_REASONING: "SR", PATTERN_RECOGNITION: "PR" }[category];
    const created = await prisma.question.create({ data: { ...data, code: `${prefix}-M${String(count + 1).padStart(4, "0")}-${randomBytes(2).toString("hex")}`, source: "MANUAL" } });
    await audit(u.id, "create", "question", created.id);
    redirect(`/console/questions/${created.id}`);
  }
  revalidatePath("/console/questions");
  return { ok: true, message: "Question saved." };
}

export async function toggleQuestion(id: string) {
  const u = await superOnly();
  const q = await prisma.question.findUniqueOrThrow({ where: { id } });
  await prisma.question.update({ where: { id }, data: { active: !q.active } });
  await audit(u.id, q.active ? "retire" : "activate", "question", id);
  revalidatePath("/console/questions");
  revalidatePath(`/console/questions/${id}`);
}

export async function aiDraft(_: ActionResult, f: FormData): Promise<ActionResult> {
  await superOnly();
  const category = str(f, "category") as Category;
  if (!CATEGORIES.includes(category)) return { error: "Choose a category." };
  const difficulty = Math.max(1, Math.min(5, Math.round(num(f, "difficulty", 3))));
  const count = Math.max(1, Math.min(10, Math.round(num(f, "count", 5))));
  const res = await draftQuestions(category, difficulty, count, str(f, "guidance").slice(0, 1000));
  if (res.error) return { error: res.error };
  return { ok: true, message: `${res.questions.length} draft(s) generated. Review them, then save the ones you want — they're stored inactive until you activate them.`, data: { category, difficulty, questions: res.questions } };
}

export async function saveAiDrafts(payload: { category: Category; difficulty: number; questions: { stem: string; options: string[]; correctIndex: number; explanation: string }[] }): Promise<ActionResult> {
  const u = await superOnly();
  if (!CATEGORIES.includes(payload.category)) return { error: "Bad category" };
  const ids = ["a", "b", "c", "d", "e"];
  const count = await prisma.question.count({ where: { source: "AI_DRAFT" } });
  let saved = 0;
  for (const [i, q] of payload.questions.slice(0, 10).entries()) {
    const options = q.options.slice(0, 5).map((t, k) => ({ id: ids[k], text: String(t).slice(0, 300) }));
    const answer = ids[q.correctIndex];
    if (validateQuestion({ stem: q.stem, options, answer, difficulty: payload.difficulty }).length) continue;
    await prisma.question.create({
      data: { code: `AI-${String(count + i + 1).padStart(4, "0")}-${randomBytes(2).toString("hex")}`, category: payload.category, difficulty: payload.difficulty, stem: q.stem.slice(0, 4000), options, answer, explanation: q.explanation.slice(0, 2000), tags: ["ai-draft"], source: "AI_DRAFT", active: false },
    });
    saved++;
  }
  await audit(u.id, "ai-draft-save", "question", undefined, { saved });
  revalidatePath("/console/questions");
  return { ok: true, message: `Saved ${saved} AI draft(s) as inactive questions.` };
}

/* ============================ Proctoring review ============================ */

async function loadAttemptScoped(u: SessionUser, attemptId: string) {
  const at = await prisma.attempt.findUniqueOrThrow({ where: { id: attemptId }, include: { candidate: { select: { collegeId: true } } } });
  assertCollege(u, at.candidate.collegeId);
  return at;
}

export async function reviewEvent(eventId: string, status: "CONFIRMED" | "DISMISSED") {
  const u = await anyAdmin();
  const ev = await prisma.proctorEvent.findUniqueOrThrow({ where: { id: eventId } });
  await loadAttemptScoped(u, ev.attemptId);
  await prisma.proctorEvent.update({ where: { id: eventId }, data: { reviewStatus: status, reviewedById: u.id } });
  revalidatePath(`/console/attempts/${ev.attemptId}`);
  revalidatePath("/console/violations");
}

export async function invalidateAttempt(attemptId: string, invalid: boolean) {
  const u = await anyAdmin();
  const at = await loadAttemptScoped(u, attemptId);
  if (at.status === "IN_PROGRESS") throw new Error("Terminate the live attempt first");
  await prisma.attempt.update({
    where: { id: attemptId },
    data: invalid ? { status: "INVALIDATED", terminationReason: `Invalidated by ${u.name} after proctoring review` } : { status: "SUBMITTED", terminationReason: null },
  });
  await audit(u.id, invalid ? "invalidate" : "reinstate", "attempt", attemptId);
  revalidatePath(`/console/attempts/${attemptId}`);
}

export async function terminateAttempt(attemptId: string) {
  const u = await anyAdmin();
  await loadAttemptScoped(u, attemptId);
  await finalizeAttempt(attemptId, "TERMINATED", `Terminated by invigilator ${u.name}`);
  await audit(u.id, "terminate", "attempt", attemptId);
  revalidatePath("/console/monitor");
  revalidatePath(`/console/attempts/${attemptId}`);
}

export async function extendAttempt(attemptId: string, minutes: number) {
  const u = await anyAdmin();
  const at = await loadAttemptScoped(u, attemptId);
  if (at.status !== "IN_PROGRESS") throw new Error("Attempt is not live");
  const m = Math.max(1, Math.min(60, Math.round(minutes)));
  await prisma.attempt.update({ where: { id: attemptId }, data: { deadlineAt: new Date(at.deadlineAt.getTime() + m * 60_000) } });
  await audit(u.id, "extend", "attempt", attemptId, { minutes: m });
  revalidatePath("/console/monitor");
  revalidatePath(`/console/attempts/${attemptId}`);
}

export async function generateProctorSummary(attemptId: string) {
  const u = await anyAdmin();
  const at = await loadAttemptScoped(u, attemptId);
  const events = await prisma.proctorEvent.findMany({ where: { attemptId }, orderBy: { createdAt: "asc" }, select: { type: true, severity: true, message: true, createdAt: true } });
  const minutes = Math.round(((at.submittedAt ?? new Date()).getTime() - at.startedAt.getTime()) / 60000);
  const text = await proctorSummary(events, at.integrityScore, minutes);
  await prisma.attempt.update({ where: { id: attemptId }, data: { aiProctorSummary: text } });
  revalidatePath(`/console/attempts/${attemptId}`);
}

/* ============================ Settings ============================ */

export async function saveSettings(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await superOnly();
  const value = { name: str(f, "name") || "Axiom Assess", supportEmail: str(f, "supportEmail"), certificateSignatory: str(f, "certificateSignatory") };
  await prisma.setting.upsert({ where: { key: "platform" }, update: { value }, create: { key: "platform", value } });
  await audit(u.id, "update", "settings", "platform", value);
  revalidatePath("/console/settings");
  return { ok: true, message: "Settings saved." };
}
