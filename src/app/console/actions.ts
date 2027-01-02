"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { randomBytes } from "crypto";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { canManageUser, HIRING_ROLES, isHiringAdmin, isId,matchesAssignment } from "@/lib/access";
import { expandGroups, mergeValues, removedGroups, sameText, type GroupRow } from "@/lib/groups";
import { collegeGroups } from "@/lib/groups-server";
import { mayChangeTest, reachesPerson } from "@/lib/access-server";
import { audit, hashPassword, requireAccess, requireRole, type SessionUser } from "@/lib/auth";
import { tick } from "@/lib/modules";
import { collegesIn, peopleIn, sightOf } from "@/lib/sight";
import { CATEGORIES, type Category, type QOption } from "@/lib/bank/types";
import { validateQuestion } from "@/lib/bank";
import { SubjectInput, SubjectDraftRequest, iqCountOk, sameMix } from "@/lib/subjects";
import { DEFAULT_PROCTORING, type ProctoringConfig } from "@/lib/engine/config";
import { looksExperienced } from "@/lib/candidates/import";
import { seesExperienced } from "@/lib/candidates/list";
import { readSheet, SheetError, type SheetData } from "@/lib/sheets";
import { candidateWhere, collegeCodeOk, collegeRollKey, generatePassword, ID_IN_USE, isRolesOnlySheet, isUniqueViolation, looksLikeUrl, makeLoginId, splitResetEligible, tokenCounterKey, validateRoleRows, validateStudentRows } from "@/lib/students";
import { saveCompany } from "@/lib/company";
import { setHelp } from "@/lib/desks/help-setup";
import { LIMITS, setLimits, type Limits } from "@/lib/home/limits";
import { signInsKept } from "@/lib/offers/access";
import { whyNotYours, yours } from "@/lib/openings/referrals";
import { Refused } from "@/lib/people/changes";
import { LIVE } from "@/lib/offers/terms";
import { rateLimit } from "@/lib/ratelimit";
import { seal } from "@/lib/secrets";
import { EXPIRED, liveCredentials, openCredentials, type CredentialRow } from "@/lib/credentials";
import { dailyCapError } from "@/lib/notify-server";
import { buildCollegeEmail, buildStudentEmail, mailErrorCategory, MailConfigError, MAX_SEND, sendBatch, smtpTransport, type Message, type Transport } from "@/lib/mail";
import { finalizeAttempt } from "@/lib/engine/attempt";
import { subjectShortfall } from "@/lib/engine/select";
import { aiEnabled, draftQuestions, draftSubjectQuestions, proctorSummary, rateDifficulty, testConnection } from "@/lib/ai";
import { MAX_QUESTION_ROWS, validateQuestionRows } from "@/lib/question-import";
import { AI_PROVIDERS, dbStore, getAiSettings, getBaseUrl, saveAiSettings as storeAi, saveEmailSettings as storeEmail } from "@/lib/settings";
import { bulkDeleteWord, confirmMatches, parseRetentionDays } from "@/lib/retention";
import { parseResumeUrl, roleNameError } from "@/lib/job-roles";
import { attemptInSight, isLaterRoundTest } from "@/lib/drive-access";
import { getRetention, logPurge, purgeProctoring, setRetention } from "@/lib/retention-server";
import { dsaShortfall, ensureVariant } from "@/lib/engine/dsa-server";
import { DSA_PAPER_SIZE } from "@/lib/engine/dsa";

export type ActionResult = { ok?: boolean; error?: string; message?: string; data?: unknown } | undefined;

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const num = (f: FormData, k: string, d = 0) => {
  const v = Number(f.get(k));
  return Number.isFinite(v) ? v : d;
};
const list = (s: string) => s.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);

async function superOnly() {
  return requireRole("SUPER_ADMIN");
}
async function anyAdmin(module: "CANDIDATES" | "TESTS") {
  return requireAccess(module, "MANAGE", "SUPER_ADMIN", "HR", "COLLEGE_ADMIN");
}
/** Question bank, subjects, AI drafting. */
async function questionsOnly() {
  return requireAccess("QUESTIONS", "MANAGE", ...HIRING_ROLES);
}
/** Candidates and tests, for HR, Company Admin and company-made roles; an Organisation Admin does none of these. */
const hiring = (module: "CANDIDATES" | "TESTS") => requireAccess(module, "MANAGE", ...HIRING_ROLES);

/** College admins may only touch their own college's records, a company-made role those within its reach. */
async function assertReaches(u: SessionUser, userId: string) {
  if (!(await reachesPerson(u, userId))) throw new Error("You don’t have access to this account.");
}

async function loadAssessmentForEdit(u: SessionUser, id: string) {
  const a = await prisma.assessment.findUnique({ where: { id } });
  if (!a) throw new Error("Assessment not found");
  if (!(await mayChangeTest(u, id))) throw new Error("Only someone who reaches everyone with this test can edit it.");
  return a;
}

/* ============================ Colleges ============================ */

const contactFields = (f: FormData) => ({
  placementContactName: str(f, "placementContactName").slice(0, 120) || null,
  placementContactEmail: str(f, "placementContactEmail").toLowerCase() || null,
});
const validEmail = (e: string) => z.string().email().max(200).safeParse(e).success;

/** FR-011: a College Admin edits only their own college's placement contact; the college comes from the session, never the form. */
export async function saveMyCollegeContact(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireRole("COLLEGE_ADMIN");
  if (!u.collegeId) return { error: "Your account isn’t linked to an organisation. Ask the Company Admin to link it." };
  const data = contactFields(f);
  if (data.placementContactEmail && !validEmail(data.placementContactEmail)) return { error: "That placement contact email isn’t valid. Check it and save again." };
  await prisma.college.update({ where: { id: u.collegeId }, data });
  await audit(u.id, "update", "college-contact", u.collegeId, data);
  revalidatePath("/console/candidates");
  return { ok: true, message: "Placement contact saved." };
}

export async function saveCollege(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireRole(...HIRING_ROLES);
  const id = str(f, "id");
  const data = {
    name: str(f, "name"),
    code: str(f, "code").toUpperCase(),
    city: str(f, "city") || null,
    departments: list(str(f, "departments")),
    batches: list(str(f, "batches")),
    ...contactFields(f),
  };
  const current = id ? (await prisma.college.findUnique({ where: { id }, select: { code: true } }))?.code : undefined;
  if (data.name.length < 3 || !collegeCodeOk(data.code, current)) return { error: "Enter a name of at least 3 characters and a code of 2–12 capital letters or digits, with no hyphen." };
  if (data.placementContactEmail && !validEmail(data.placementContactEmail)) return { error: "That placement contact email isn’t valid. Check it and save again." };
  let saved: { id: string; name: string; code: string; departments: string[]; batches: string[] };
  try {
    const c = id ? await prisma.college.update({ where: { id }, data }) : await prisma.college.create({ data });
    await audit(u.id, id ? "update" : "create", "college", c.id, data);
    saved = { id: c.id, name: c.name, code: c.code, departments: c.departments, batches: c.batches };
  } catch {
    return { error: "An organisation with that code already exists. Choose another code." };
  }
  revalidatePath("/console/colleges");
  return { ok: true, message: id ? "Organisation updated." : "Organisation created.", data: saved };
}

export async function toggleCollege(id: string) {
  const u = await superOnly();
  const c = await prisma.college.findUniqueOrThrow({ where: { id } });
  await prisma.college.update({ where: { id }, data: { active: !c.active } });
  await audit(u.id, c.active ? "deactivate" : "activate", "college", id);
  revalidatePath("/console/colleges");
}

/* ============================ Users ============================ */

/** Said for employees and for people with an offer alike, so it doesn't tell which (offer-and-join BR-10). */
const KEPT = "The company looks after this account, or you referred this person. Nothing was changed.";
/** One entry per person who was given a new password: an offer shows them (offer-and-join, DESIGN section 3). */
const passwordEntries = (u: SessionUser, ids: string[]) => prisma.auditLog.createMany({ data: ids.map((entityId) => ({ actorId: u.id, action: "reset-password", entity: "user", entityId })) });

export async function toggleUser(id: string) {
  const u = await anyAdmin("CANDIDATES");
  const target = await prisma.user.findUniqueOrThrow({ where: { id }, include: { employee: { select: { id: true } } } });
  if (target.id === u.id) throw new Error("You can’t deactivate your own account.");
  if (target.role !== "CANDIDATE" || !canManageUser(u, target)) throw new Error("You don’t have access to this account."); // candidates only; staff go through setUserActive
  await assertReaches(u, id);
  if ((await signInsKept(u, [id])).size) return { error: KEPT }; // returned, because what is thrown is hidden on the live site
  await prisma.user.update({ where: { id }, data: { active: !target.active } });
  await audit(u.id, target.active ? "deactivate" : "activate", "user", id);
  revalidatePath("/console/candidates", "layout");
  revalidatePath("/console/admins");
}

export async function resetPassword(id: string): Promise<ActionResult> {
  const u = await anyAdmin("CANDIDATES");
  const target = await prisma.user.findUniqueOrThrow({ where: { id }, include: { employee: { select: { id: true } } } });
  if (!canManageUser(u, target)) return { error: "You don’t have access to this account." };
  await assertReaches(u, id);
  if ((await signInsKept(u, [id])).size) return { error: KEPT };
  const pw = generatePassword();
  await prisma.user.update({ where: { id }, data: { passwordHash: await hashPassword(pw), mustChangePassword: true, passwordChangedAt: new Date() } });
  await audit(u.id, "reset-password", "user", id);
  return { ok: true, message: `New temporary password for ${target.email ?? target.loginId}: ${pw}` };
}

const BATCH = 500;
const HASH_CHUNK = 25;
const MAX_STUDENT_ROWS = 5000;

/**
 * Bulk student import from .xlsx/.csv (or pasted CSV). New students get a generated password; existing ones
 * (same college + roll number) are updated, and only get a new password when `resetExisting` is ticked.
 * A "password" column in the sheet is ignored: every password is generated and must be changed at first sign-in.
 */
export async function importStudents(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await anyAdmin("CANDIDATES");
  if (importing.has(u.id)) return { error: "An import is already running. Wait for it to finish." };
  if (!await rateLimit(`import:u:${u.id}`, 3, 10 * 60_000)) return { error: "Too many imports. Try again in a few minutes." };
  importing.add(u.id);
  try { return await runImport(u, f); } finally { importing.delete(u.id); }
}

/** One student from a form, as the only row of a file (experienced-candidates FR-2). Somebody already here is pointed to, never changed. */
export async function addStudent(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await anyAdmin("CANDIDATES");
  if (!await rateLimit(`add-student:u:${u.id}`, 60, 10 * 60_000)) return { error: "That’s a lot of students one by one. Wait a few minutes, or upload a file." };
  const headers = ["name", "roll number", "email", "department", "batch", "roles"];
  const r = await runImport(u, f, { headers, rows: [{ row: 1, cells: Object.fromEntries(headers.map((h) => [h, f.getAll(h).map(String).join("; ")])) }] });
  const d = r?.data as { created?: number; rejected?: { reason: string }[] } | undefined;
  if (!r?.ok) return r;
  return d?.created ? { ...r, message: "Added. This is the only time their sign-in is shown." } : { error: d?.rejected?.[0]?.reason ?? "They could not be added. Try again." };
}

// shortcut: in-flight guard is per process; with several instances use a DB/Redis lock.
const importing = new Set<string>();

/** `one`: a single student typed into a form. */
async function runImport(u: SessionUser, f: FormData, one?: SheetData): Promise<ActionResult> {
  const file = f.get("file");
  const pasted = str(f, "csv");
  let sheet: SheetData;
  try {
    if (one) sheet = one;
    else if (file && typeof file === "object" && "arrayBuffer" in file && (file as File).size > 0) sheet = await readSheet(file as File, (file as File).name || "", { maxRows: MAX_STUDENT_ROWS });
    else if (pasted) sheet = await readSheet(Buffer.from(pasted, "utf8"), "pasted.csv", { maxRows: MAX_STUDENT_ROWS });
    else return { error: "Upload a file or paste CSV." };
  } catch (e) {
    if (e instanceof SheetError) return { error: e.message };
    throw e;
  }
  if (looksExperienced(sheet.headers)) return { error: "This is a file of people with experience, as it has no roll numbers. Upload it under Experienced." };
  const rolesOnly = isRolesOnlySheet(sheet.headers);
  for (const h of rolesOnly ? [] : ["name", "roll number"]) if (!sheet.headers.includes(h)) return { error: `The sheet needs a "${h}" column.` };
  if (!sheet.rows.length) return { error: "The sheet has no candidate rows. Add them under the header row and upload again." };
  if (rolesOnly && u.role === "COLLEGE_ADMIN") return { error: "Only HR can update roles." };

  const resetExisting = f.get("resetExisting") === "on";
  // The server decides the college: a College Admin's own, never a form value; anyone else must pick an active one within their reach.
  const collegeId = u.role === "COLLEGE_ADMIN" ? u.collegeId : str(f, "collegeId");
  const college = collegeId ? await prisma.college.findFirst({ where: { AND: [collegesIn(sightOf(u))], id: collegeId, ...(u.role === "COLLEGE_ADMIN" ? {} : { active: true }) }, select: { id: true, code: true, departments: true, batches: true } }) : null;
  if (!college) return { error: u.role === "COLLEGE_ADMIN" ? "Your organisation was not found." : "Choose an organisation." };
  if (rolesOnly) return updateRolesOnly(u, college.id, sheet.rows);

  const wantedIds = new Set<string>();
  const wantedEmails = new Set<string>();
  for (const { cells } of sheet.rows) {
    try { wantedIds.add(makeLoginId(college.code, cells["roll number"] ?? "")); } catch { /* reported per row below */ }
    const e = (cells["email"] ?? "").trim().toLowerCase();
    if (e) wantedEmails.add(e);
  }
  const pick = { id: true, role: true, collegeId: true, rollNumber: true, loginId: true, employee: { select: { id: true } } } as const;
  // SPEC §14: existing students are matched by college + stored roll number; login IDs are only checked for clashes.
  const hrFields = u.role !== "COLLEGE_ADMIN"; // hiring-drives Part 1: only Super Admin/HR set roles and resume links
  const jobRoles = hrFields ? await prisma.jobRole.findMany({ select: { id: true, name: true, active: true } }) : [];
  const [inCollege, idHolders, mailOwners, groupsInUse] = await Promise.all([
    prisma.user.findMany({ where: { role: "CANDIDATE", collegeId: college.id }, select: pick, orderBy: { createdAt: "asc" } }),
    prisma.user.findMany({ where: { loginId: { in: [...wantedIds] } }, select: pick }),
    prisma.user.findMany({ where: { OR: [...wantedEmails].map((e) => ({ email: sameText(e) })) }, select: { id: true, email: true } }),
    prisma.user.groupBy({ by: ["department", "batch"], where: { role: "CANDIDATE", collegeId: college.id } }),
  ]);
  const byCollegeRoll = new Map<string, (typeof inCollege)[number]>();
  for (const x of inCollege) if (x.collegeId && x.rollNumber) { const k = collegeRollKey(x.collegeId, x.rollNumber); if (!byCollegeRoll.has(k)) byCollegeRoll.set(k, x); } // oldest wins on legacy duplicates
  const { valid: usable, rejected, newBranches, newBatches } = validateStudentRows(sheet.rows, {
    revealEmailOwner: isHiringAdmin(u),
    // Spellings already used by this college's students count as known, so a new upload reuses them (same merge as collegeGroups).
    college: { ...college, departments: mergeValues(college.departments, groupsInUse.map((g) => g.department)), batches: mergeValues(college.batches, groupsInUse.map((g) => g.batch)) },
    byCollegeRoll,
    byLoginId: new Map(idHolders.map((x) => [x.loginId!, x])),
    emailsInUse: new Map(mailOwners.map((x) => [x.email!.toLowerCase(), x.id])),
    jobRoles,
    hrFields,
  });
  if (one && usable[0]?.userId) return { error: `Roll number ${usable[0].rollNumber} is already here.`, data: { here: usable[0].userId } };
  // An upload must not set the email or password of an account someone signs in to work with (see canManageUser).
  const kept = new Set([...inCollege.filter((x) => x.employee).map((x) => x.id), ...(await signInsKept(u, usable.flatMap((r) => r.userId ?? [])))]);
  const valid = usable.filter((r) => !r.userId || !kept.has(r.userId));
  for (const r of usable) if (!valid.includes(r)) rejected.push({ row: r.row, reason: KEPT });
  const ignoredHr = !hrFields && sheet.rows.some(({ cells }) => (cells["roles"] ?? "").trim() || (cells["resume link"] ?? "").trim());

  // Hash everything first, in small sequential chunks (bcrypt is CPU-bound; 500 at once starves the server).
  const plan = valid.map((r) => ({ r, userId: r.userId, password: undefined as string | undefined, hash: "" }));
  const needPw = plan.filter((p) => !p.userId || resetExisting);
  for (let i = 0; i < needPw.length; i += HASH_CHUNK) {
    await Promise.all(needPw.slice(i, i + HASH_CHUNK).map(async (p) => { p.password = generatePassword(); p.hash = await hashPassword(p.password); }));
  }
  const write = (p: (typeof plan)[number]) => {
    // Blank cells never erase what is already stored.
    const common = { name: p.r.name, rollNumber: p.r.rollNumber, ...(p.r.email && { email: p.r.email }), ...(p.r.department && { department: p.r.department }), ...(p.r.batch && { batch: p.r.batch }) };
    const secret = p.password ? { passwordHash: p.hash, mustChangePassword: true, passwordChangedAt: new Date() } : {};
    const roleCreate = p.r.jobRoleIds?.map((roleId) => ({ roleId }));
    const url = p.r.resumeUrl;
    return p.userId
      ? prisma.user.update({ where: { id: p.userId }, data: { ...common, ...secret, ...(roleCreate && { jobRoles: { deleteMany: {}, create: roleCreate } }), ...(url && { profile: { upsert: { create: { resumeUrl: url }, update: { resumeUrl: url } } } }) }, select: { id: true } })
      : prisma.user.create({ data: { ...common, ...secret, loginId: p.r.loginId, role: "CANDIDATE", collegeId: p.r.collegeId, ...(roleCreate && { jobRoles: { create: roleCreate } }), ...(url && { profile: { create: { resumeUrl: url } } }) } as Prisma.UserUncheckedCreateInput, select: { id: true } });
  };
  // Credentials are collected only for rows that were really committed, so a failing batch never loses the others.
  const creds: { userId: string; name: string; loginId: string; email?: string; collegeId: string; password: string }[] = [];
  let created = 0, updated = 0;
  const commit = (p: (typeof plan)[number], id: string) => {
    if (p.userId) updated++; else created++;
    if (p.password) creds.push({ userId: id, name: p.r.name, loginId: p.r.loginId, email: p.r.email, collegeId: p.r.collegeId, password: p.password });
  };
  for (let i = 0; i < plan.length; i += BATCH) {
    const planned = plan.slice(i, i + BATCH);
    const since = await signInsKept(u, planned.flatMap((p) => p.userId ?? [])); // hashing takes minutes: an offer may have been approved meanwhile
    const chunk = planned.filter((p) => !p.userId || !since.has(p.userId));
    for (const p of planned) if (!chunk.includes(p)) rejected.push({ row: p.r.row, reason: KEPT });
    try {
      const done = await prisma.$transaction(chunk.map(write)); // all-or-nothing per batch
      chunk.forEach((p, j) => commit(p, done[j].id));
    } catch {
      for (const p of chunk) { // fall back to row by row so one bad row costs only itself
        try { commit(p, (await write(p)).id); } catch (e) {
          rejected.push({ row: p.r.row, reason: isUniqueViolation(e) ? ID_IN_USE : "This row could not be saved." });
        }
      }
    }
  }
  const renewed = new Set(plan.filter((p) => p.userId).map((p) => p.userId));
  await passwordEntries(u, creds.map((c) => c.userId).filter((id) => renewed.has(id)));
  rejected.sort((a, b) => a.row - b.row);
  if (newBranches.length || newBatches.length) {
    // Re-read inside the transaction: the lists read before the slow commit loop may be stale.
    await prisma.$transaction(async (tx) => {
      const cur = await tx.college.findUniqueOrThrow({ where: { id: college.id }, select: { departments: true, batches: true } });
      await tx.college.update({ where: { id: college.id }, data: { departments: mergeValues(cur.departments, newBranches), batches: mergeValues(cur.batches, newBatches) } });
    });
  }
  await audit(u.id, "import", "students", college.id, { created, updated, rejected: rejected.length, resetExisting, newBranches, newBatches });
  revalidatePath("/console/candidates");
  const token = creds.length ? seal({ students: creds }, "credentials", { ttlSec: 3600, actorId: u.id }) : "";
  return {
    ok: true,
    message: `${created} created, ${updated} updated, ${rejected.length} rejected.${ignoredHr ? " Roles and resume links are set by HR; those columns were ignored." : ""}`,
    data: {
      created, updated, rejectedCount: rejected.length, newBranches, newBatches,
      rejected: rejected.slice(0, 200),
      credentials: token,
      preview: creds.slice(0, 20).map((c) => ({ name: c.name, loginId: c.loginId, email: c.email })),
    },
  };
}

/** roles-upload: roll number + roles, no names. Overwrites matched students' roles; creates and deletes no students, touches no other field. */
async function updateRolesOnly(u: SessionUser, collegeId: string, rows: { row: number; cells: Record<string, string> }[]): Promise<ActionResult> {
  const [inCollege, jobRoles] = await Promise.all([
    prisma.user.findMany({ where: { role: "CANDIDATE", collegeId }, select: { id: true, role: true, collegeId: true, rollNumber: true, loginId: true }, orderBy: { createdAt: "asc" } }),
    prisma.jobRole.findMany({ select: { id: true, name: true, active: true } }),
  ]);
  const byCollegeRoll = new Map<string, (typeof inCollege)[number]>();
  for (const x of inCollege) if (x.rollNumber) { const k = collegeRollKey(collegeId, x.rollNumber); if (!byCollegeRoll.has(k)) byCollegeRoll.set(k, x); } // oldest wins, as in the full import
  const { valid, rejected, unchanged } = validateRoleRows(rows, { collegeId, byCollegeRoll, jobRoles });
  const write = (v: (typeof valid)[number]) => prisma.user.update({ where: { id: v.userId }, data: { jobRoles: { deleteMany: {}, create: v.roleIds.map((roleId) => ({ roleId })) } }, select: { id: true } });
  let updated = 0;
  for (let i = 0; i < valid.length; i += BATCH) {
    const chunk = valid.slice(i, i + BATCH);
    try { await prisma.$transaction(chunk.map(write)); updated += chunk.length; } catch {
      for (const v of chunk) { try { await write(v); updated++; } catch { rejected.push({ row: v.row, reason: "This row could not be saved." }); } }
    }
  }
  rejected.sort((a, b) => a.row - b.row);
  await audit(u.id, "import.roles", "students", collegeId, { updated, unchanged, rejected: rejected.length });
  revalidatePath("/console/candidates");
  return {
    ok: true,
    message: `Roles updated for ${updated} candidate${updated === 1 ? "" : "s"}.${unchanged ? ` ${unchanged} left as they were (blank roles).` : ""}${rejected.length ? ` ${rejected.length} row${rejected.length === 1 ? "" : "s"} skipped.` : ""}`,
    data: { created: 0, updated, rejectedCount: rejected.length, rejected: rejected.slice(0, 200), credentials: "", preview: [], newBranches: [], newBatches: [] },
  };
}

/* ============================ Credentials email ============================ */

const sendSchema = z
  .object({ token: z.string().max(3_000_000).optional(), userIds: z.array(z.string().max(40)).max(MAX_SEND).optional(), toStudents: z.boolean(), toCollege: z.boolean() })
  .refine((v) => !!v.token !== !!v.userIds?.length, { message: "Select candidates, or send from an import result." })
  .refine((v) => v.toStudents || v.toCollege, { message: "Choose who to email." });
type SendInput = z.infer<typeof sendSchema>;

export type SendResult = { sent: string[]; failed: { recipient: string; error: string }[]; skipped: number; noEmail: number; noContact: string[]; batchKey: string; token?: string; reset?: number };

// shortcut: in-flight guard is per process (same as imports); use a DB/Redis lock with several instances.
const sending = new Set<string>();

/** Rows must already be live (scope + mustChangePassword checked). Recipients come from the DB only. */
async function deliver(u: SessionUser, rows: CredentialRow[], o: { toStudents: boolean; toCollege: boolean; batchKey: string; transport: Transport }): Promise<SendResult> {
  const ids = [...new Set(rows.map((r) => r.collegeId))];
  const [colleges, assigned, baseUrl] = await Promise.all([
    prisma.college.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, code: true, placementContactEmail: true } }),
    prisma.assessmentAssignment.findMany({ where: { collegeId: { in: ids }, assessment: { published: true, archived: false } }, orderBy: { createdAt: "desc" }, select: { collegeId: true, department: true, batch: true, assessment: { select: { title: true } } } }),
    getBaseUrl(),
  ]);
  // Newest published assignment that covers this student's college, department ("" = all) and batch ("" = all).
  const testOf = (r: CredentialRow) => assigned.find((a) => matchesAssignment(r, a))?.assessment.title;
  const messages: Message[] = [];
  let noEmail = 0;
  const noContact: string[] = [];
  if (o.toStudents) {
    for (const r of rows) {
      if (!r.email) { noEmail++; continue; }
      messages.push({ kind: "credentials-student", to: r.email, userId: r.userId, collegeId: r.collegeId, ...buildStudentEmail(r, baseUrl, testOf(r)) });
    }
  }
  if (o.toCollege) {
    for (const c of colleges) {
      if (!c.placementContactEmail) { noContact.push(c.name); continue; }
      const { attachment, ...m } = await buildCollegeEmail(c, rows.filter((r) => r.collegeId === c.id), baseUrl);
      messages.push({ kind: "credentials-college", to: c.placementContactEmail, collegeId: c.id, attachment, ...m });
    }
  }
  const res = await sendBatch(messages, { batchKey: o.batchKey, actorId: u.id }, { transport: o.transport });
  return { ...res, noEmail, noContact, batchKey: o.batchKey };
}

/** Per-college daily cap, counted from EmailLog so it holds across processes. Returns an error message or null. */
async function runSend(u: SessionUser, v: SendInput): Promise<ActionResult> {
  let tx: Awaited<ReturnType<typeof smtpTransport>>;
  try { tx = await smtpTransport(); } catch (e) { // before any password reset, so a misconfigured server never costs anyone their password
    if (e instanceof MailConfigError) return { error: e.message };
    throw e;
  }
  if (!await rateLimit(`mail:u:${u.id}`, 5, 10 * 60_000)) return { error: "Too many sends. Try again in a few minutes." };
  const scope = sightOf(u);
  let rows: CredentialRow[];
  let token = v.token;
  let reset: number | undefined;
  let resetIds: string[] = [];
  const skippedReset = { inProgress: 0, noEmail: 0, badName: 0, kept: 0 };
  let badName = 0;
  if (token) {
    const opened = openCredentials(token, u.id);
    if (!opened || !tokenCounterKey(token)) return { error: EXPIRED };
    const live = await liveCredentials(opened, scope);
    rows = live.filter((r) => !looksLikeUrl(r.name));
    badName = live.length - rows.length;
    if (!rows.length) return { error: live.length ? "These names can’t be emailed. Fix the names, then send again." : "All of these candidates have already changed their password, so there is nothing to send." };
    const cap = await dailyCapError(rows, v);
    if (cap) return { error: cap };
  } else {
    // FR-013: passwords can only be emailed when generated in this action, so reset them first.
    const can = await resettable(u, v.userIds!);
    const split = splitResetEligible(can, { toCollege: v.toCollege });
    Object.assign(skippedReset, split.skipped, { kept: v.userIds!.length - can.length });
    if (v.toCollege) { // the sheet needs somewhere to go, checked before anything is reset
      const colleges = await prisma.college.findMany({ where: { id: { in: [...new Set(split.eligible.map((x) => x.collegeId!))] } }, select: { name: true, placementContactEmail: true } });
      const missing = colleges.filter((c) => !c.placementContactEmail).map((c) => c.name);
      if (missing.length) return { error: `Add a placement contact email first for: ${missing.join(", ")}. Nothing was reset.` };
    }
    const plan = split.eligible.map((x) => ({ x }));
    if (!plan.length) return { error: "None of the selected candidates can be emailed. We skip anyone mid-test, without an email, or with an unusable name, and accounts that are disabled or looked after by the company. Nothing was reset." };
    const cap = await dailyCapError(plan.map((p) => ({ collegeId: p.x.collegeId!, email: p.x.email })), v);
    if (cap) return { error: cap };
    try { await tx.transport.verify?.(); } catch (e) { // before any reset: a dead mail server must not cost anyone their password
      return { error: mailErrorCategory(`${(e as { code?: string })?.code ?? ""} ${(e as Error)?.message ?? ""}`) + " Nothing was reset." };
    }
    rows = await applyResets(u, plan.map((p) => p.x));
    skippedReset.kept += plan.length - rows.length;
    reset = rows.length;
    resetIds = rows.map((r) => r.userId);
    if (!rows.length) return { error: "Passwords couldn’t be reset, so nothing was sent. Try again." };
    token = seal({ students: rows }, "credentials", { ttlSec: 3600, actorId: u.id }); // lets "Retry failed" work without storing passwords
  }
  const batchKey = `tok:${tokenCounterKey(token)}`;
  let res: SendResult;
  try {
    res = await deliver(u, rows, { toStudents: v.toStudents, toCollege: v.toCollege, batchKey, transport: tx.transport });
  } catch {
    // Passwords may already be reset: always hand back the token so they can be downloaded or retried.
    await audit(u.id, "send-credentials", "credentials", batchKey, { toStudents: v.toStudents, toCollege: v.toCollege, reset: resetIds.length, resetIds, error: true });
    return { error: reset ? "Sending failed after passwords were reset. Download the credentials below or retry." : "Sending failed. Try again.", data: { token, reset } };
  }
  await audit(u.id, "send-credentials", "credentials", batchKey, { toStudents: v.toStudents, toCollege: v.toCollege, reset: resetIds.length, resetIds, sent: res.sent.length, failed: res.failed.length });
  revalidatePath("/console/candidates");
  const skipBits = [...(skippedReset.inProgress ? [`${skippedReset.inProgress} skipped (test in progress)`] : []), ...(skippedReset.noEmail ? [`${skippedReset.noEmail} skipped (no email)`] : []), ...(skippedReset.badName + badName ? [`${skippedReset.badName + badName} skipped (unusable name)`] : []), ...(skippedReset.kept ? [`${skippedReset.kept} skipped (disabled, or looked after by the company)`] : [])];
  const bits = [`${res.sent.length} sent`, `${res.failed.length} failed`, ...(res.skipped ? [`${res.skipped} already sent`] : []), ...(res.noEmail ? [`${res.noEmail} candidates without email`] : []), ...(res.noContact.length ? [`no placement contact for ${res.noContact.join(", ")}`] : []), ...skipBits];
  return { ok: res.failed.length === 0, ...(res.failed.length ? {} : { message: bits.join(", ") + "." }), data: { ...res, token, reset, summary: bits.join(", ") + "." } };
}

/** Send from an upload result (`token`) or from selected students (`userIds`, which resets their passwords first). */
type Resettable = { id: string; name: string; loginId: string | null; email: string | null; collegeId: string | null; rollNumber: string | null; department: string | null; batch: string | null; inProgress: boolean };

/** Active candidates among `ids` inside the actor's scope, with a login ID and college. Not one who signs in as an employee (see canManageUser), nor one with an offer the actor may not see. */
async function resettable(u: SessionUser, ids: string[]): Promise<Resettable[]> {
  const kept = await signInsKept(u, ids);
  const found = await prisma.user.findMany({
    where: { AND: [peopleIn(sightOf(u))], id: { in: ids }, role: "CANDIDATE", employee: null, collegeId: { not: null }, active: true },
    select: { id: true, name: true, loginId: true, email: true, collegeId: true, rollNumber: true, department: true, batch: true, attempts: { where: { status: "IN_PROGRESS" }, select: { id: true }, take: 1 } },
  });
  return found.filter((x) => x.loginId && x.collegeId && !kept.has(x.id)).map(({ attempts, ...x }) => ({ ...x, inProgress: attempts.length > 0 }));
}

/** New temporary passwords, saved in chunks; a chunk that fails, or someone sent an offer meanwhile, keeps the old password and is left out. */
async function applyResets(u: SessionUser, users: Resettable[]): Promise<CredentialRow[]> {
  const plan = users.map((x) => ({ x, password: generatePassword(), hash: "" }));
  for (let i = 0; i < plan.length; i += HASH_CHUNK) await Promise.all(plan.slice(i, i + HASH_CHUNK).map(async (p) => { p.hash = await hashPassword(p.password); }));
  const rows: CredentialRow[] = [];
  for (let i = 0; i < plan.length; i += BATCH) {
    const since = await signInsKept(u, plan.slice(i, i + BATCH).map((p) => p.x.id)); // asked again: hashing takes minutes
    const chunk = plan.slice(i, i + BATCH).filter((p) => !since.has(p.x.id));
    try {
      await prisma.$transaction([
        ...chunk.map((p) => prisma.user.update({ where: { id: p.x.id }, data: { passwordHash: p.hash, mustChangePassword: true, passwordChangedAt: new Date() }, select: { id: true } })),
        passwordEntries(u, chunk.map((p) => p.x.id)),
      ]);
      for (const p of chunk) rows.push({ userId: p.x.id, name: p.x.name, loginId: p.x.loginId!, email: p.x.email ?? undefined, collegeId: p.x.collegeId!, password: p.password, rollNumber: p.x.rollNumber ?? undefined, department: p.x.department ?? undefined, batch: p.x.batch ?? undefined });
    } catch { /* this chunk keeps its old passwords */ }
  }
  return rows;
}

const filterSchema = z.object({ q: z.string().max(200).optional(), college: z.string().max(40).optional(), dept: z.string().max(120).optional(), batch: z.string().max(40).optional(), role: z.string().max(40).optional() });

/** Ids of every candidate matching the Candidates filter in the actor's scope ("Select all N matching"). */
export async function matchingCandidateIds(input: unknown): Promise<ActionResult> {
  const u = await anyAdmin("CANDIDATES");
  const p = filterSchema.safeParse(input);
  if (!p.success) return { error: "That filter didn’t work. Clear it and try again." };
  const { role, ...rest } = p.data;
  const ids = await prisma.user.findMany({ where: candidateWhere(sightOf(u), { ...rest, jobRole: role || undefined, students: seesExperienced(u) }), select: { id: true }, orderBy: { name: "asc" }, take: MAX_SEND + 1 });
  if (ids.length > MAX_SEND) return { error: `More than ${MAX_SEND.toLocaleString()} candidates match. Narrow the filter.` };
  return { ok: true, data: { ids: ids.map((x) => x.id) } };
}

const downloadSchema = z.object({ userIds: z.array(z.string().max(40)).min(1, "Select at least one candidate.").max(MAX_SEND) });

/** "Reset passwords and download": resets, then hands back a sealed token for POST /api/credentials/download. Sends nothing. */
export async function resetForDownload(input: unknown): Promise<ActionResult> {
  const u = await anyAdmin("CANDIDATES");
  if (!tick(u, "DOWNLOADS")) return { error: "Your role doesn’t include downloads, so nothing was reset." };
  const p = downloadSchema.safeParse(input);
  if (!p.success) return { error: p.error.issues[0].message };
  if (sending.has(u.id)) return { error: "A reset is already running. Wait for it to finish." };
  sending.add(u.id);
  try {
    if (!await rateLimit(`export:u:${u.id}`, 5, 10 * 60_000)) return { error: "Too many exports. Try again in a few minutes." };
    // toCollege: true only waives the email check; a download needs no email.
    const split = splitResetEligible(await resettable(u, p.data.userIds), { toCollege: true });
    if (!split.eligible.length) return { error: "None of the selected candidates can be reset. We skip anyone mid-test, and accounts that are disabled or looked after by the company. Nothing was reset." };
    const rows = await applyResets(u, split.eligible);
    if (!rows.length) return { error: "Passwords couldn’t be reset. Try again." };
    const token = seal({ students: rows }, "credentials", { ttlSec: 3600, actorId: u.id });
    await audit(u.id, "export-credentials", "credentials", tokenCounterKey(token) ?? "", { count: rows.length, resetIds: rows.map((r) => r.userId) });
    revalidatePath("/console/candidates");
    const skipped = p.data.userIds.length - rows.length;
    return { ok: true, data: { token, summary: `${rows.length} password(s) reset${skipped ? `, ${skipped} skipped (mid-test, unusable name, disabled, or looked after by the company)` : ""}.` } };
  } finally { sending.delete(u.id); }
}

export async function sendCredentials(input: unknown): Promise<ActionResult> {
  const u = await anyAdmin("CANDIDATES");
  const p = sendSchema.safeParse(input);
  if (!p.success) return { error: p.error.issues[0].message };
  return guardedSend(u, p.data);
}

async function guardedSend(u: SessionUser, v: SendInput): Promise<ActionResult> {
  if (sending.has(u.id)) return { error: "A send is already running. Wait for it to finish." };
  sending.add(u.id);
  try { return await runSend(u, v); } finally { sending.delete(u.id); }
}

/** Same token and options again: recipients already `sent` for that batch are skipped. Token only: a retry never resets passwords. */
export async function retryCredentials(input: unknown): Promise<ActionResult> {
  const u = await anyAdmin("CANDIDATES");
  const p = sendSchema.safeParse(input);
  if (!p.success) return { error: p.error.issues[0].message };
  if (!p.data.token) return { error: "This retry has nothing to resend. Send the logins again instead." };
  return guardedSend(u, p.data);
}

export async function sendTestEmail(): Promise<ActionResult> {
  const u = await superOnly();
  let tx: Awaited<ReturnType<typeof smtpTransport>>;
  try { tx = await smtpTransport(); } catch (e) {
    if (e instanceof MailConfigError) return { error: e.message };
    throw e;
  }
  if (!await rateLimit(`mail:u:${u.id}`, 5, 10 * 60_000)) return { error: "Too many sends. Try again in a few minutes." };
  const me = await prisma.user.findUnique({ where: { id: u.id }, select: { email: true } });
  if (!me?.email) return { error: "Your account has no email address. Add one on the Users page, then send again." };
  const res = await sendBatch(
    [{ kind: "test", to: me.email, subject: "Test email", text: "Your email settings work.", html: "<p>Your email settings work.</p>" }],
    { batchKey: `test:${randomBytes(6).toString("hex")}`, actorId: u.id },
    { transport: tx.transport },
  );
  await audit(u.id, "test", "settings", "email.smtp", { ok: res.failed.length === 0 });
  return res.failed.length ? { error: `Test email failed. ${mailErrorCategory(res.failed[0].error)}` } :{ ok: true, message: `Test email sent to ${me.email}.` };
}

/* ============================ Assessments ============================ */

const shortfallMessage = (short: { name: string; requested: number; available: number }[]) =>
  `Can't publish: ${short.map((s) => `${s.name} has ${s.available} active questions, ${s.requested} requested`).join("; ")}.`;

export async function saveAssessment(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await anyAdmin("TESTS");
  const id = str(f, "id");
  // DSA + LLD (specs/features/dsa-lld-25): 25 questions, HR splits DSA / LLD; no IQ mix, no subjects.
  const dsa = str(f, "kind") === "DSA_LLD";
  const dsaCount = dsa ? num(f, "dsaCount", 20) : 20;
  if (dsa && (!Number.isInteger(dsaCount) || dsaCount < 0 || dsaCount > DSA_PAPER_SIZE)) return { error: `DSA questions must be a whole number from 0 to ${DSA_PAPER_SIZE}.` };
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
  // Subject counts arrive as subj_<subjectId>; ids are re-checked against the DB below, never trusted.
  const subjectMix: Record<string, number> = {};
  for (const [k, v] of f.entries()) {
    if (!k.startsWith("subj_")) continue;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0 || n > 200) return { error: "Each subject question count must be a whole number from 0 to 200." };
    if (n > 0) subjectMix[k.slice(5)] = n;
  }
  const hasSubjects = !dsa && Object.keys(subjectMix).length > 0;
  const iqCount = dsa ? DSA_PAPER_SIZE : Math.round(num(f, "questionCount", 30));
  const hasIq = !dsa && iqCount > 0;
  const iqWeightRaw = num(f, "iqWeight", 50);
  if (hasSubjects && hasIq && (!Number.isInteger(iqWeightRaw) || iqWeightRaw < 0 || iqWeightRaw > 100)) return { error: "IQ weight must be a whole number from 0 to 100." };
  const iqWeight = hasSubjects && hasIq ? iqWeightRaw : 50;
  const startsAt = new Date(str(f, "startsAt") + ":00+05:30");
  const endsAt = new Date(str(f, "endsAt") + ":00+05:30");
  const data = {
    title: str(f, "title"),
    description: str(f, "description"),
    instructions: str(f, "instructions"),
    durationMinutes: Math.round(num(f, "durationMinutes", 30)),
    questionCount: iqCount,
    negativeMarking: Math.max(0, Math.min(1, num(f, "negativeMarking", 0))),
    categoryMix,
    difficultyMix,
    subjectMix,
    iqWeight,
    startsAt,
    endsAt,
    certificateEnabled: f.get("certificateEnabled") === "on",
    showReview: f.get("showReview") === "on",
    proctoring: proctoring as unknown as Prisma.InputJsonValue,
    kind: dsa ? ("DSA_LLD" as const) : ("APTITUDE" as const),
    dsaCount,
    ...(dsa ? { categoryMix: {}, subjectMix: {}, negativeMarking: 0, iqWeight: 0 } : {}),
  };
  if (data.title.length < 3) return { error: "Enter a title of at least 3 characters." };
  if (data.durationMinutes < 5 || data.durationMinutes > 300) return { error: "Duration must be between 5 and 300 minutes." };
  if (!dsa && !iqCountOk(data.questionCount, hasSubjects)) return { error: hasSubjects ? "IQ question count must be 0 or between 5 and 200." : "Question count must be between 5 and 200." };
  if (hasIq && !Object.keys(categoryMix).length) return { error: "Select at least one question category." };
  const existing = id ? await loadAssessmentForEdit(u, id) : null;
  if (hasSubjects) {
    // New additions must be active subjects; ones already in this assessment may have been deactivated since.
    const kept = new Set(Object.keys((existing?.subjectMix ?? {}) as Record<string, number>));
    const ids = Object.keys(subjectMix);
    const known = await prisma.subject.findMany({ where: { id: { in: ids } }, select: { id: true, active: true } });
    if (known.length !== ids.length || known.some((s) => !s.active && !kept.has(s.id))) return { error: "A chosen subject is missing or inactive. Remove it, or activate it under Subjects." };
  }
  if (!dsa && !Object.values(difficultyMix).some((v) => v > 0)) return { error: "Set at least one difficulty level above 0." };
  if (isNaN(startsAt.getTime()) || isNaN(endsAt.getTime()) || endsAt <= startsAt) return { error: "Set a close time after the open time." };
  const available = hasIq ? await prisma.question.count({ where: { active: true, category: { in: Object.keys(categoryMix) as Category[] } } }) : 0;
  if (hasIq && available < data.questionCount) return { error: `Only ${available} active questions exist in the chosen categories. Lower the count or add categories.` };

  if (id && existing) {
    const started = await prisma.attempt.count({ where: { assessmentId: id } });
    if (started && (existing.kind !== data.kind || existing.dsaCount !== dsaCount)) return { error: "Candidates have already started this assessment — its type and DSA / LLD split are locked." };
    if (existing.published && dsa) {
      const short = await dsaShortfall(dsaCount);
      if (short.length) return { error: dsaShortMessage(short) };
    }
    if (started && (existing.questionCount !== data.questionCount || !sameMix(existing.categoryMix, categoryMix) || !sameMix(existing.subjectMix, subjectMix) || existing.iqWeight !== data.iqWeight)) {
      return { error: "Candidates have already started this assessment — question count, category mix, subjects and IQ weight are locked." };
    }
    // FR-028 also applies to edits of a published test, or candidates would hit a failing start.
    if (existing.published && hasSubjects && !sameMix(existing.subjectMix, subjectMix)) {
      const short = await subjectShortfall(subjectMix);
      if (short.length) return { error: shortfallMessage(short) };
    }
  }

  // "Who takes this" (FR-002): rows are re-derived from stored options; a College Admin's college is always their own (BR-001).
  // Assignments are rewritten on create, or on edit only when the picker says its selection changed.
  let rows: GroupRow[] | null = null;
  // A College Admin only ever sees and replaces their own college's rows; other colleges' rows stay untouched.
  const own = u.role === "COLLEGE_ADMIN" ? { collegeId: u.collegeId ?? "__none__" } : {};
  if (!id || f.get("groupsChanged") === "1") {
    const colleges = u.role === "COLLEGE_ADMIN" ? (u.collegeId ? [u.collegeId] : []) : [...new Set(f.getAll("colleges").map(String))];
    const reach = sightOf(u)?.organisations;
    if (reach && colleges.some((c) => !reach.includes(c))) return { error: "Choose at least one organisation." }; // the form offers only theirs
    const opts = colleges.length ? await collegeGroups(colleges) : [];
    // Hiring admins may leave groups empty and name candidates on the Assignments tab instead (dsa-lld FR-9).
    const namedOnly = !colleges.length && u.role !== "COLLEGE_ADMIN";
    if (!namedOnly && (!opts.length || opts.length !== colleges.length)) return { error: "Choose at least one organisation." };
    const g = namedOnly ? { rows: [], unknown: [] } : expandGroups(opts, f.getAll("branches").map(String), f.getAll("batches").map(String));
    if (g.unknown.length) return { error: `${g.unknown.join(", ")} isn't a branch or batch of any chosen organisation.` };
    if (!namedOnly && !g.rows.length) return { error: "None of the chosen organisations has those branches and batches." };
    rows = g.rows;
    if (id) {
      const old = await prisma.assessmentAssignment.findMany({ where: { assessmentId: id, ...own }, select: { collegeId: true, department: true, batch: true } });
      const removed = removedGroups(old, rows);
      if (removed.length) {
        // Same rule as assessmentsForCandidate: "" means any value, otherwise branch/batch match without case.
        const match = (r: GroupRow) => ({ collegeId: r.collegeId, ...(r.department ? { department: sameText(r.department) } : {}), ...(r.batch ? { batch: sameText(r.batch) } : {}) });
        const lost = { role: "CANDIDATE" as const, active: true, attempts: { none: { assessmentId: id } }, OR: removed.map(match) };
        // Subtract the kept ones with positive filters: Prisma NOT skips null branch/batch values.
        const [all, kept] = await Promise.all([
          prisma.user.count({ where: lost }),
          prisma.user.count({ where: { AND: [lost, { OR: rows.map(match) }] } }),
        ]);
        const n = all - kept;
        if (n > 0 && f.get("confirmRemoval") !== "on") return { error: `This removes ${n === 1 ? "1 candidate who hasn't" : `${n} candidates who haven't`} started yet. Tick 'Remove them' to save.` };
      }
    }
  }

  // hiring-drives: a test in round 2+ of a drive is drive-only (owner decision); no college assignments.
  if (id && rows?.length && (await isLaterRoundTest(id))) return { error: "This test is round 2 or later of a hiring drive, so only shortlisted candidates take it. Remove the organisations and save again." };
  const saved = await prisma.$transaction(async (tx) => {
    const s = id
      ? await tx.assessment.update({ where: { id }, data })
      : await tx.assessment.create({ data: { ...data, createdById: u.id, collegeId: u.role === "COLLEGE_ADMIN" ? u.collegeId : null } });
    if (rows) {
      await tx.assessmentAssignment.deleteMany({ where: { assessmentId: s.id, ...own } });
      await tx.assessmentAssignment.createMany({ data: rows.map((r) => ({ ...r, assessmentId: s.id })) });
    }
    return s;
  });
  await audit(u.id, id ? "update" : "create", "assessment", saved.id, { subjectMix, iqWeight, ...(rows ? { groups: rows.length } : {}) });
  revalidatePath("/console/assessments");
  if (!id) redirect(`/console/assessments/${saved.id}`);
  revalidatePath(`/console/assessments/${saved.id}`);
  return { ok: true, message: "Assessment saved." };
}

export async function setAssessmentFlag(id: string, flag: "published" | "resultsPublished" | "archived", value: boolean) {
  const u = await anyAdmin("TESTS");
  const a = await loadAssessmentForEdit(u, id); // also results: College admins publish those of their own assessments only
  if (flag === "published" && value) {
    if (a.kind === "DSA_LLD") {
      const short = await dsaShortfall(a.dsaCount);
      if (short.length) return { error: dsaShortMessage(short) };
    }
    const short = await subjectShortfall((a.subjectMix ?? {}) as Record<string, number>);
    if (short.length) return { error: shortfallMessage(short) };
  }
  await prisma.assessment.update({ where: { id }, data: { [flag]: value } });
  await audit(u.id, `${flag}:${value}`, "assessment", id);
  revalidatePath(`/console/assessments/${id}`);
  revalidatePath("/console/assessments");
  revalidatePath("/console/results");
}

export async function removeAssignment(id: string) {
  const u = await anyAdmin("TESTS");
  const asg = await prisma.assessmentAssignment.findUniqueOrThrow({ where: { id } });
  if (u.role === "COLLEGE_ADMIN" ? asg.collegeId !== u.collegeId : !(await mayChangeTest(u, asg.assessmentId))) throw new Error("You can only manage your own organisation.");
  await prisma.assessmentAssignment.delete({ where: { id } });
  await audit(u.id, "unassign", "assessment", asg.assessmentId, { collegeId: asg.collegeId });
  revalidatePath(`/console/assessments/${asg.assessmentId}`);
}

/* ============================ Subjects ============================ */

/** FR-016 / BR-008: only the Super Admin manages subjects. */
export async function saveSubject(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await questionsOnly();
  const id = str(f, "id");
  const pass = str(f, "passPercent");
  const parsed = SubjectInput.safeParse({
    name: str(f, "name"),
    description: str(f, "description"),
    marksCorrect: num(f, "marksCorrect", NaN),
    marksWrong: num(f, "marksWrong", NaN),
    passPercent: pass === "" ? null : Number(pass),
  });
  if (!parsed.success) return { error: "Name (1–80 chars), marks per correct answer (above 0, up to 100), marks deducted (0–100) and an optional pass percentage (0–100) are required." };
  try {
    const s = id ? await prisma.subject.update({ where: { id }, data: parsed.data }) : await prisma.subject.create({ data: parsed.data });
    await audit(u.id, id ? "update" : "create", "subject", s.id, parsed.data);
  } catch (e) {
    if (isUniqueViolation(e)) return { error: "A subject with that name already exists. Choose another name." };
    throw e;
  }
  revalidatePath("/console/subjects");
  return { ok: true, message: id ? "Subject updated." : "Subject created." };
}

/** Deactivating never touches the subject's questions (spec edge case). */
export async function toggleSubject(id: string) {
  const u = await questionsOnly();
  const s = await prisma.subject.findUniqueOrThrow({ where: { id } });
  await prisma.subject.update({ where: { id }, data: { active: !s.active } });
  await audit(u.id, s.active ? "deactivate" : "activate", "subject", id);
  revalidatePath("/console/subjects");
  revalidatePath(`/console/subjects/${id}`);
}

/* ============================ Questions ============================ */

export async function saveQuestion(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await questionsOnly();
  const id = str(f, "id");
  const difficulty = Math.round(num(f, "difficulty", 3));
  const existing = id ? await prisma.question.findUnique({ where: { id } }) : null;
  // A subject or DSA + LLD question keeps its subject / variant and section and never gains a category.
  const isSubject = !!existing?.subjectId || !!existing?.dsaSection;
  const category = (isSubject ? existing?.category : str(f, "category")) as Category;
  if (!isSubject && !CATEGORIES.includes(category)) return { error: "Choose a valid category." };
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
  // A hand-edited difficulty is the author's call, so the "AI" badge must go.
  const data = { ...(isSubject ? {} : { category }), difficulty, ...(existing && existing.difficulty !== difficulty ? { difficultySource: "AUTHOR" as const } : {}), stem: q.stem, options: options as unknown as Prisma.InputJsonValue, answer: q.answer, explanation: str(f, "explanation"), tags: list(str(f, "tags")), active: f.get("active") === "on" };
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

const questionImporting = new Set<string>(); // shortcut: per process, like the student import guard

/** FR-017..FR-021: Super Admin uploads a question sheet into a subject (BR-008). */
export async function importQuestions(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await questionsOnly();
  if (questionImporting.has(u.id)) return { error: "An import is already running. Wait for it to finish." };
  if (!await rateLimit(`qimport:u:${u.id}`, 5, 10 * 60_000)) return { error: "Too many imports. Try again in a few minutes." };
  questionImporting.add(u.id);
  try {
    const subject = await prisma.subject.findUnique({ where: { id: str(f, "subjectId") } });
    if (!subject) return { error: "This subject no longer exists. Reload the page." };
    const file = f.get("file");
    if (!file || typeof file !== "object" || !("arrayBuffer" in file) || (file as File).size === 0) return { error: "Choose an .xlsx or .csv file." };
    let sheet;
    try { sheet = await readSheet(file as File, (file as File).name || "", { maxRows: MAX_QUESTION_ROWS }); } catch (e) {
      if (e instanceof SheetError) return { error: e.message };
      throw e;
    }
    for (const h of ["question", "option a", "option b", "correct answer"]) if (!sheet.headers.includes(h)) return { error: `The sheet needs a "${h}" column.` };
    if (!sheet.rows.length) return { error: "The sheet has no question rows." };

    const stems = await prisma.question.findMany({ where: { subjectId: subject.id }, select: { stem: true } });
    const { valid, rejected } = validateQuestionRows(sheet.rows, new Set(stems.map((s) => s.stem)));

    // Blank difficulty: AI rating when AI is on, else (or when the AI call fails) 3 / DEFAULT.
    const blank = valid.filter((q) => q.difficulty === null);
    const ratings = blank.length && (await aiEnabled())
      ? await rateDifficulty(blank.map((q) => ({ stem: q.stem, options: q.options.map((o) => o.text), answer: q.answer })))
      : blank.map(() => null);
    const rated = new Map(blank.map((q, i) => [q, ratings[i]]));
    let aiRated = 0;
    const data = valid.map((q) => {
      const ai = rated.get(q) ?? null;
      if (ai) aiRated++;
      return {
        code: `SQ-${randomBytes(5).toString("hex")}`,
        subjectId: subject.id,
        difficulty: q.difficulty ?? ai ?? 3,
        difficultySource: q.difficulty !== null ? ("AUTHOR" as const) : ai ? ("AI" as const) : ("DEFAULT" as const),
        stem: q.stem,
        options: q.options.map((o) => ({ id: o.id.toLowerCase(), text: o.text })) as Prisma.InputJsonValue, // stored ids are lowercase, as the question form writes them
        answer: q.answer.toLowerCase(),
        explanation: q.explanation,
        tags: [],
        source: "MANUAL" as const,
        active: true,
      };
    });
    const CHUNK = 200;
    const writes = [];
    for (let i = 0; i < data.length; i += CHUNK) writes.push(prisma.question.createMany({ data: data.slice(i, i + CHUNK) }));
    if (writes.length) await prisma.$transaction(writes); // all chunks commit together: no half-imported sheet
    const defaulted = blank.length - aiRated;
    await audit(u.id, "import", "question", subject.id, { imported: data.length, aiRated, defaulted, rejected: rejected.length });
    revalidatePath("/console/questions");
    revalidatePath(`/console/subjects/${subject.id}`);
    return {
      ok: true,
      message: `Imported ${data.length} question(s); ${aiRated} AI-rated${defaulted ? `, ${defaulted} set to difficulty 3 (no AI rating)` : ""}; ${rejected.length} rejected.`,
      data: { imported: data.length, aiRated, defaulted, rejectedCount: rejected.length, rejected: rejected.slice(0, 100) },
    };
  } finally {
    questionImporting.delete(u.id);
  }
}

export async function toggleQuestion(id: string) {
  const u = await questionsOnly();
  const q = await prisma.question.findUniqueOrThrow({ where: { id } });
  await prisma.question.update({ where: { id }, data: { active: !q.active } });
  await audit(u.id, q.active ? "retire" : "activate", "question", id);
  revalidatePath("/console/questions");
  revalidatePath(`/console/questions/${id}`);
}

export async function aiDraft(_: ActionResult, f: FormData): Promise<ActionResult> {
  await questionsOnly();
  const category = str(f, "category") as Category;
  if (!CATEGORIES.includes(category)) return { error: "Choose a category." };
  const difficulty = Math.max(1, Math.min(5, Math.round(num(f, "difficulty", 3))));
  const count = Math.max(1, Math.min(10, Math.round(num(f, "count", 5))));
  const res = await draftQuestions(category, difficulty, count, str(f, "guidance").slice(0, 1000));
  if (res.error) return { error: res.error };
  return { ok: true, message: `${res.questions.length} draft(s) generated${res.dropped ? ` (${res.dropped} malformed draft${res.dropped === 1 ? " was" : "s were"} dropped)` : ""}. Review them, then save the ones you want — they're stored inactive until you activate them.`, data: { category, difficulty, questions: res.questions } };
}

export async function saveAiDrafts(payload: { category: Category; difficulty: number; questions: { stem: string; options: string[]; correctIndex: number; explanation: string }[] }): Promise<ActionResult> {
  const u = await questionsOnly();
  if (!CATEGORIES.includes(payload.category)) return { error: "Choose a valid category." };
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

/** FR-023: AI drafts for a subject. Super Admin only; audited with counts, never the prompt. */
export async function aiDraftSubject(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await questionsOnly();
  const p = SubjectDraftRequest.safeParse({ subjectId: str(f, "subjectId"), count: num(f, "count", 5), difficulty: num(f, "difficulty", 3), requirements: str(f, "requirements") });
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Check the form." };
  if (!(await aiEnabled())) return { error: "AI is not configured. Set it up under Settings → AI." };
  if (!await rateLimit(`aidraft:u:${u.id}`, 10, 10 * 60_000)) return { error: "Too many drafting requests. Try again in a few minutes." };
  const subject = await prisma.subject.findUnique({ where: { id: p.data.subjectId } });
  if (!subject || !subject.active) return { error: "This subject is missing or inactive. Activate it under Subjects." };
  const res = await draftSubjectQuestions(subject, p.data.count, p.data.difficulty, p.data.requirements);
  await audit(u.id, "ai-draft", "subject", subject.id, { requested: p.data.count, difficulty: p.data.difficulty, drafted: res.questions.length, dropped: res.dropped, failed: !!res.error });
  if (res.error) return { error: res.error };
  return { ok: true, message: `${res.questions.length} draft(s) generated${res.dropped ? ` (${res.dropped} malformed draft${res.dropped === 1 ? " was" : "s were"} dropped)` : ""}. Review them, then save the ones you want. They're stored inactive until you activate them.`, data: { subjectId: subject.id, difficulty: p.data.difficulty, questions: res.questions } };
}

export async function saveSubjectDrafts(payload: { subjectId: string; difficulty: number; questions: { stem: string; options: string[]; correctIndex: number; explanation: string }[] }): Promise<ActionResult> {
  const u = await questionsOnly();
  const subject = await prisma.subject.findUnique({ where: { id: String(payload.subjectId) } });
  const difficulty = Number(payload.difficulty);
  if (subject && !subject.active) return { error: "This subject is inactive. Activate it before saving drafts." };
  if (!subject || !(difficulty >= 1 && difficulty <= 5 && Number.isInteger(difficulty))) return { error: "Choose a subject and a difficulty from 1 to 5." };
  const ids = ["a", "b", "c", "d", "e"]; // stored ids are lowercase; the engine compares raw strings
  const rows = [];
  for (const q of (Array.isArray(payload.questions) ? payload.questions : []).slice(0, 20)) {
    if (!q || typeof q !== "object") continue;
    const options = (Array.isArray(q.options) ? q.options : []).slice(0, 5).map((t, k) => ({ id: ids[k], text: String(t).slice(0, 300) }));
    const answer = ids[q.correctIndex];
    if (!answer || validateQuestion({ stem: String(q.stem ?? ""), options, answer, difficulty }).length) continue;
    rows.push({
      code: `AI-${randomBytes(5).toString("hex")}`,
      subjectId: subject.id,
      difficulty,
      difficultySource: "AUTHOR" as const,
      stem: String(q.stem).slice(0, 4000),
      options: options as Prisma.InputJsonValue,
      answer,
      explanation: String(q.explanation ?? "").slice(0, 2000),
      tags: ["ai-draft"],
      source: "AI_DRAFT" as const,
      active: false,
    });
  }
  if (rows.length) await prisma.question.createMany({ data: rows });
  await audit(u.id, "ai-draft-save", "subject", subject.id, { saved: rows.length });
  revalidatePath("/console/questions");
  revalidatePath(`/console/subjects/${subject.id}`);
  return { ok: true, message: `Saved ${rows.length} AI draft(s) as inactive questions.` };
}

/* ============================ Proctoring review ============================ */

async function loadAttemptScoped(u: SessionUser, attemptId: string) {
  const at = await attemptInSight(sightOf(u), attemptId);
  if (!at) throw new Error("Attempt not found.");
  return at;
}

export async function reviewEvent(eventId: string, status: "CONFIRMED" | "DISMISSED") {
  const u = await anyAdmin("TESTS");
  const ev = await prisma.proctorEvent.findUniqueOrThrow({ where: { id: eventId } });
  const { candidateId } = await loadAttemptScoped(u, ev.attemptId);
  const no = await whyNotYours(u.id, { users: [candidateId] });
  if (no) return { error: no };
  await prisma.proctorEvent.update({ where: { id: eventId }, data: { reviewStatus: status, reviewedById: u.id } });
  revalidatePath(`/console/attempts/${ev.attemptId}`);
  revalidatePath("/console/violations");
}

export async function invalidateAttempt(attemptId: string, invalid: boolean) {
  const u = await anyAdmin("TESTS");
  const at = await loadAttemptScoped(u, attemptId);
  const no = await whyNotYours(u.id, { users: [at.candidateId] });
  if (no) return { error: no };
  if (at.status === "IN_PROGRESS") throw new Error("This attempt is still live. Terminate it first.");
  await prisma.attempt.update({
    where: { id: attemptId },
    data: invalid ? { status: "INVALIDATED", terminationReason: `Invalidated by ${u.name} after proctoring review` } : { status: "SUBMITTED", terminationReason: null },
  });
  await audit(u.id, invalid ? "invalidate" : "reinstate", "attempt", attemptId);
  revalidatePath(`/console/attempts/${attemptId}`);
}

export async function terminateAttempt(attemptId: string) {
  const u = await anyAdmin("TESTS");
  const { candidateId } = await loadAttemptScoped(u, attemptId);
  const no = await whyNotYours(u.id, { users: [candidateId] });
  if (no) return { error: no };
  await finalizeAttempt(attemptId, "TERMINATED", `Terminated by invigilator ${u.name}`);
  await audit(u.id, "terminate", "attempt", attemptId);
  revalidatePath("/console/monitor");
  revalidatePath(`/console/attempts/${attemptId}`);
}

export async function extendAttempt(attemptId: string, minutes: number) {
  const u = await anyAdmin("TESTS");
  const at = await loadAttemptScoped(u, attemptId);
  const no = await whyNotYours(u.id, { users: [at.candidateId] });
  if (no) return { error: no };
  if (at.status !== "IN_PROGRESS") throw new Error("This attempt has already ended.");
  const m = Math.max(1, Math.min(60, Math.round(minutes)));
  await prisma.attempt.update({ where: { id: attemptId }, data: { deadlineAt: new Date(at.deadlineAt.getTime() + m * 60_000) } });
  await audit(u.id, "extend", "attempt", attemptId, { minutes: m });
  revalidatePath("/console/monitor");
  revalidatePath(`/console/attempts/${attemptId}`);
}

export async function generateProctorSummary(attemptId: string) {
  const u = await anyAdmin("TESTS");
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
  const url = z.string().url().regex(/^https?:\/\//).safeParse(str(f, "baseUrl") || "http://localhost:3100");
  if (!url.success) return { error: "Enter a platform URL that starts with http:// or https://." };
  const value = { name: str(f, "name") || "Axiom Assess", supportEmail: str(f, "supportEmail"), certificateSignatory: str(f, "certificateSignatory"), baseUrl: url.data.replace(/\/+$/, "") };
  await dbStore.set("platform", value);
  await audit(u.id, "update", "settings", "platform", value);
  revalidatePath("/console/settings", "layout");
  return { ok: true, message: "Settings saved." };
}

/** What people outside see on the jobs page, and where it is (openings). */
export async function saveCompanyName(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await superOnly();
  try {
    await saveCompany(u, { name: str(f, "name"), slug: str(f, "slug") });
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    return { error: e.message };
  }
  revalidatePath("/console/settings", "layout");
  return { ok: true, message: "Company saved." };
}

const smtpSchema = z.object({
  host: z.string().min(1).max(255),
  port: z.coerce.number().int().min(1).max(65535),
  security: z.enum(["tls", "starttls", "none"]),
  user: z.string().max(255),
  password: z.string().max(500),
  fromName: z.string().max(200),
  fromAddress: z.string().email(),
});

export async function saveEmailSettings(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await superOnly();
  const parsed = smtpSchema.safeParse({
    host: str(f, "host"), port: str(f, "port"), security: str(f, "security"), user: str(f, "user"),
    fromName: str(f, "fromName"), fromAddress: str(f, "fromAddress"), password: String(f.get("password") ?? ""),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].path.join(".") + ": " + parsed.error.issues[0].message };
  try { await storeEmail(parsed.data); } catch (e) { return { error: (e as Error).message }; }
  const { password, ...meta } = parsed.data;
  await audit(u.id, "update", "settings", "email.smtp", { ...meta, passwordChanged: !!password });
  revalidatePath("/console/settings", "layout");
  return { ok: true, message: "Email settings saved." };
}

const aiSchema = z
  .object({
    provider: z.enum(AI_PROVIDERS),
    apiKey: z.string().max(500),
    model: z.string().max(200),
    baseUrl: z.string().max(500),
  })
  .refine((v) => (v.provider === "selfhosted" ? v.baseUrl !== "" : true), { path: ["baseUrl"], message: "required for self-hosted" })
  .refine((v) => v.baseUrl === "" || /^https?:\/\/\S+$/.test(v.baseUrl), { path: ["baseUrl"], message: "must be an http(s) URL" })
  // The base URL is written to the audit log, so it must never carry a credential.
  .refine((v) => !/^https?:\/\/[^/?#]*@/i.test(v.baseUrl), { path: ["baseUrl"], message: "must not contain a user name or password (user:pass@); put the key in the API key field" });

export async function saveAiSettings(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await superOnly();
  const parsed = aiSchema.safeParse({ provider: str(f, "provider"), apiKey: String(f.get("apiKey") ?? ""), model: str(f, "model"), baseUrl: str(f, "baseUrl") });
  if (!parsed.success) return { error: parsed.error.issues[0].path.join(".") + ": " + parsed.error.issues[0].message };
  try { await storeAi({ ...parsed.data, baseUrl: parsed.data.baseUrl || undefined }); } catch (e) { return { error: (e as Error).message }; }
  await audit(u.id, "update", "settings", "ai.provider", { provider: parsed.data.provider, model: parsed.data.model, baseUrl: parsed.data.baseUrl, apiKeyChanged: !!parsed.data.apiKey });
  revalidatePath("/console/settings", "layout");
  return { ok: true, message: "AI settings saved." };
}

export async function testAiConnection(): Promise<{ ok: true } | { ok: false; error: string }> {
  const u = await superOnly();
  const res = await testConnection();
  try {
    await audit(u.id, "test", "settings", "ai.provider", { provider: (await getAiSettings())?.provider ?? "env", ok: res.ok });
  } catch (e) {
    console.error(`[ai] could not audit connection test: ${(e as Error).message}`);
  }
  return res;
}

// ---- data-cleanup: proctoring retention and permanent deletes (Super Admin only) ----

export async function saveRetention(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await superOnly();
  const days = parseRetentionDays(str(f, "days"));
  if (days === undefined) return { error: "Pick Off or one of the listed periods." };
  await setRetention({ ...(await getRetention()), days });
  await audit(u.id, "update", "settings", "retention", { days });
  revalidatePath("/console/settings", "layout");
  return { ok: true, message: days ? `Saved. Proctoring data is deleted ${days} days after each test ends.` : "Saved. Proctoring data is kept." };
}

/** Who to contact about harassment, and how long closed questions for a desk are kept (run-the-day D9, FR-C9). */
export async function saveHelp(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await superOnly();
  try {
    await setHelp(u, { contact: str(f, "contact"), months: Number(str(f, "months")) });
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    return { error: e.message };
  }
  revalidatePath("/console/settings", "layout");
  revalidatePath("/my", "layout");
  return { ok: true, message: "Help saved." };
}

/** After how many working days the dashboard calls something late (hr-home FR-B2). */
export async function saveLimits(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await superOnly();
  try {
    await setLimits(u, Object.fromEntries(Object.keys(LIMITS).map((k) => [k, str(f, k) === "" ? NaN : Number(str(f, k))])) as Limits);
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    return { error: e.message };
  }
  revalidatePath("/console", "layout");
  return { ok: true, message: "Days saved." };
}

export async function purgeNow(): Promise<ActionResult> {
  const u = await superOnly();
  const { days } = await getRetention();
  if (!days) return { error: "Choose a period first." };
  const r = await purgeProctoring(days);
  await logPurge(u.id, days, r);
  revalidatePath("/console/settings", "layout");
  return { ok: true, message: `Deleted proctoring data from ${r.tests} test${r.tests === 1 ? "" : "s"}.` };
}

const IN_PROGRESS_REFUSAL = "A test is in progress. Wait until it ends, then delete.";
/** The same offers whose deletion the database refuses (offer_keep_live in 7_offers). */
const KEEPS_CANDIDATE = { state: { in: [...LIVE, "JOINED"] } };

export async function deleteAssessment(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await superOnly();
  const id = str(f, "id");
  if (!isId(id)) return { error: "Assessment not found." };
  const a = await prisma.assessment.findUnique({ where: { id }, select: { title: true, _count: { select: { attempts: true } } } });
  if (!a) return { error: "Assessment not found." };
  if (!confirmMatches(str(f, "confirm"), a.title)) return { error: "Type the assessment name exactly to confirm." };
  if (await prisma.attempt.count({ where: { assessmentId: id, status: "IN_PROGRESS" } })) return { error: IN_PROGRESS_REFUSAL };
  await prisma.assessment.delete({ where: { id } }); // cascades: attempts (with flags, photos, certificates), assignments, team
  await audit(u.id, "delete", "assessment", id, { attempts: a._count.attempts });
  revalidatePath("/console/assessments");
  redirect("/console/assessments");
}

/** With those HR marked as the same person's. Once the account is gone nothing says whose they were. */
const applicationsOf = (user: Prisma.UserWhereInput): Prisma.ApplicationWhereInput => ({ OR: [{ user }, { sameAs: { user } }] });

export async function deleteCandidate(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await superOnly();
  const id = str(f, "id");
  if (!isId(id)) return { error: "Candidate not found." };
  const c = await prisma.user.findUnique({ where: { id }, select: { role: true, loginId: true, email: true, employee: { select: { id: true } }, _count: { select: { attempts: true } } } });
  if (!c || c.role !== "CANDIDATE") return { error: "Candidate not found." };
  if (c.employee) return { error: "They sign in as an employee with this account. Stop their sign-in on their employee record first." };
  if (!confirmMatches(str(f, "confirm"), c.loginId ?? c.email ?? "")) return { error: "Type the login ID exactly to confirm." };
  const no = await whyNotYours(u.id, { users: [id] }); // their application goes with the account (openings BR-5)
  if (no) return { error: no };
  if (await prisma.attempt.count({ where: { candidateId: id, status: "IN_PROGRESS" } })) return { error: IN_PROGRESS_REFUSAL };
  if (await prisma.offer.count({ where: { candidateId: id, ...KEEPS_CANDIDATE } })) return { error: "They have an offer. Withdraw it first, then delete." };
  // cascades: attempts (with flags, photos, certificates), profile, resume, comments about them
  await prisma.$transaction([prisma.emailLog.deleteMany({ where: { userId: id } }), prisma.application.deleteMany({ where: applicationsOf({ id }) }), prisma.user.delete({ where: { id } })]);
  await audit(u.id, "delete", "candidate", id, { attempts: c._count.attempts });
  revalidatePath("/console/candidates");
  redirect("/console/candidates");
}

const deleteManySchema = z.object({ userIds: z.array(z.string().max(40)).min(1, "Select at least one candidate.").max(MAX_SEND), confirm: z.string().max(500) });

/** bulk-student-delete: Super Admin and HR delete selected students, as the single delete does; anyone mid-test or signing in as an employee is skipped. */
export async function deleteCandidates(input: unknown): Promise<ActionResult> {
  const u = await requireRole(...HIRING_ROLES);
  const p = deleteManySchema.safeParse(input);
  if (!p.success) return { error: p.error.issues[0]?.message ?? "That didn’t work. Reload the page and try again." };
  const word = bulkDeleteWord(p.data.userIds.length);
  if (!confirmMatches(p.data.confirm, word)) return { error: `Type ${word} exactly to confirm.` };
  const mine = new Set((await yours(u.id, { users: p.data.userIds })).map((x) => x.id));
  const found = await prisma.user.findMany({ where: { id: { in: p.data.userIds }, role: "CANDIDATE" }, select: { id: true, employee: { select: { id: true } }, attempts: { where: { status: "IN_PROGRESS" }, select: { id: true }, take: 1 }, offers: { where: KEEPS_CANDIDATE, select: { id: true }, take: 1 } } });
  const ids = found.filter((c) => !mine.has(c.id) && !c.attempts.length && !c.employee && !c.offers.length).map((c) => c.id);
  const skipped = found.length - ids.length;
  // cascades: attempts (with flags, photos, certificates), profile, resume, comments about them; re-checks mid-test at delete time
  const them = { id: { in: ids }, role: "CANDIDATE", employee: null, attempts: { none: { status: "IN_PROGRESS" } }, offers: { none: KEEPS_CANDIDATE } } satisfies Prisma.UserWhereInput;
  const [, , del] = await prisma.$transaction([
    prisma.emailLog.deleteMany({ where: { userId: { in: ids } } }),
    prisma.application.deleteMany({ where: applicationsOf(them) }),
    prisma.user.deleteMany({ where: them }),
  ]);
  await audit(u.id, "delete-bulk", "candidate", undefined, { count: del.count, skipped, ids });
  revalidatePath("/console/candidates");
  return { ok: true, data: { deleted: del.count, skipped } };
}

const dsaShortMessage = (short: { variant: number; section: string; have: number }[]) =>
  `Not enough active DSA + LLD questions: ${short.map((x) => `Test ${x.variant} ${x.section} has ${x.have}`).join(", ")}.`;

// ---- dsa-lld FR-9: candidates named on an assessment (hiring admins) ----

export async function addAssessmentCandidate(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await hiring("TESTS");
  const assessmentId = str(f, "assessmentId");
  const who = str(f, "who");
  if (!isId(assessmentId) || !who) return { error: "Enter a login ID or email." };
  const a = await prisma.assessment.findUnique({ where: { id: assessmentId }, select: { kind: true } });
  if (!a || !(await mayChangeTest(u, assessmentId))) return { error: "Assessment not found." };
  const c = await prisma.user.findFirst({ where: { AND: [peopleIn(sightOf(u))], role: "CANDIDATE", OR: [{ loginId: sameText(who) }, { email: sameText(who) }] }, select: { id: true, name: true } });
  if (!c) return { error: `No candidate with login ID or email "${who}".` };
  await prisma.assessmentCandidate.upsert({ where: { assessmentId_userId: { assessmentId, userId: c.id } }, update: {}, create: { assessmentId, userId: c.id, addedById: u.id } });
  let note = "";
  if (a.kind === "DSA_LLD") {
    const pick = Number(str(f, "variant"));
    // HR's pick applies only if the candidate has no variant yet (BR-2); Auto waits for login or first open.
    if ([1, 2, 3].includes(pick)) {
      const v = await ensureVariant(c.id, { variant: pick, setById: u.id });
      note = v === pick ? ` on Test ${v}` : `; they already sit Test ${v}, which can't change`;
    }
  }
  await audit(u.id, "add-candidate", "assessment", assessmentId, { userId: c.id });
  revalidatePath(`/console/assessments/${assessmentId}`);
  return { ok: true, message: `Added ${c.name}${note}.` };
}

export async function removeAssessmentCandidate(assessmentId: string, userId: string) {
  const u = await hiring("TESTS");
  if (!isId(assessmentId) || !isId(userId) || !(await mayChangeTest(u, assessmentId)) || !(await reachesPerson(u, userId))) return { error: "Candidate or assessment not found. Reload the page." };
  if (await prisma.attempt.count({ where: { assessmentId, candidateId: userId } })) return { error: "They have started this test, so they stay on it." };
  await prisma.assessmentCandidate.deleteMany({ where: { assessmentId, userId } });
  await audit(u.id, "remove-candidate", "assessment", assessmentId, { userId });
  revalidatePath(`/console/assessments/${assessmentId}`);
}

// ---- hiring-drives Part 1: job roles (Super Admin and HR) ----

export async function addJobRole(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireRole(...HIRING_ROLES);
  const name = str(f, "name");
  const bad = roleNameError(name);
  if (bad) return { error: bad };
  const clash = await prisma.jobRole.findFirst({ where: { name: sameText(name) }, select: { name: true } });
  if (clash) return { error: `A role named "${clash.name}" already exists.` };
  const r = await prisma.jobRole.create({ data: { name }, select: { id: true } });
  await audit(u.id, "jobrole.add", "jobrole", r.id, { name });
  revalidatePath("/console/candidates/roles");
  return { ok: true, message: `Added ${name}.` };
}

export async function setJobRoleActive(id: string, active: boolean) {
  const u = await requireRole(...HIRING_ROLES);
  if (!isId(id)) return;
  await prisma.jobRole.update({ where: { id }, data: { active } });
  await audit(u.id, "jobrole.active", "jobrole", id, { active });
  revalidatePath("/console/candidates/roles");
}

/** Replaces a student's roles with the given set (unknown ids are dropped). */
export async function setStudentJobRoles(userId: string, roleIds: string[]): Promise<ActionResult> {
  const u = await hiring("CANDIDATES");
  if (!isId(userId) || !Array.isArray(roleIds) || roleIds.length > 50) return { error: "Couldn’t save these roles. Choose up to 50 and try again." };
  const c = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
  if (!c || c.role !== "CANDIDATE" || !(await reachesPerson(u, userId))) return { error: "Candidate not found." };
  const ids = (await prisma.jobRole.findMany({ where: { id: { in: roleIds.filter(isId) } }, select: { id: true } })).map((r) => r.id);
  await prisma.$transaction([
    prisma.studentJobRole.deleteMany({ where: { userId } }),
    prisma.studentJobRole.createMany({ data: ids.map((roleId) => ({ userId, roleId })) }),
  ]);
  await audit(u.id, "jobrole.assign", "candidate", userId, { roleIds: ids });
  revalidatePath(`/console/candidates/${userId}`);
  return { ok: true, message: "Roles saved." };
}

export async function saveResumeUrl(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await hiring("CANDIDATES");
  const userId = str(f, "userId");
  if (!isId(userId) || !(await reachesPerson(u, userId))) return { error: "Candidate not found." };
  const p = parseResumeUrl(str(f, "url"));
  if ("error" in p) return { error: p.error };
  const c = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
  if (!c || c.role !== "CANDIDATE") return { error: "Candidate not found." };
  await prisma.candidateProfile.upsert({ where: { userId }, create: { userId, resumeUrl: p.url }, update: { resumeUrl: p.url } });
  await audit(u.id, "resume.link", "candidate", userId, { set: !!p.url });
  revalidatePath(`/console/candidates/${userId}`);
  return { ok: true, message: p.url ? "Resume link saved." : "Resume link removed." };
}
