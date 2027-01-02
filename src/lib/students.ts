import { randomInt } from "crypto";
import { canonical } from "./groups";
import { parseResumeUrl, parseRoleCell, type KnownRole } from "./job-roles";
import { peopleIn, type Sight } from "./sight";

/** Candidate login ID: COLLEGECODE-ROLL, upper-cased, whitespace removed. */
export function makeLoginId(collegeCode: string, roll: string): string {
  const code = collegeCode.replace(/\s+/g, "").toUpperCase();
  const r = roll.replace(/\s+/g, "").toUpperCase();
  if (!code || !r) throw new Error("Organisation code and roll number are required");
  const id = `${code}-${r}`;
  if (id.includes("@")) throw new Error("Login ID cannot contain @"); // "@" would be parsed as an email at sign-in
  return id;
}

/**
 * Backfill login ID for a legacy candidate: CODE-ROLL when possible, else CODE-<first 8 of user id> ("NA" with no college).
 * Fully upper-cased, because sign-in upper-cases what is typed and the lookup is exact.
 */
export function backfillLoginId(collegeCode: string | null | undefined, roll: string | null | undefined, userId: string): { id: string; fallback: boolean } {
  const code = collegeCode?.trim() ?? "";
  try {
    return { id: makeLoginId(code, roll?.trim() ?? ""), fallback: false };
  } catch {
    return { id: `${code || "NA"}-${userId.slice(0, 8)}`.replace(/[\s@]+/g, "").toUpperCase(), fallback: true };
  }
}

// No "-"/"_" (base64url): a leading "-" is rewritten by the sheet formula-injection guard and would corrupt the password.
const PW_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
export function generatePassword(): string {
  return Array.from({ length: 10 }, () => PW_ALPHABET[randomInt(PW_ALPHABET.length)]).join("");
}

/** No "-": login IDs are CODE-ROLL, so a hyphen in a code would let two colleges produce the same ID. */
export const COLLEGE_CODE_RE = /^[A-Z0-9]{2,12}$/;

/** New or changed codes must match COLLEGE_CODE_RE; a legacy code left unchanged (even with a hyphen) is kept, so contact edits need no rename. */
export const collegeCodeOk = (code: string, current?: string): boolean => (current !== undefined && code === current.toUpperCase()) || COLLEGE_CODE_RE.test(code);

/** Roll numbers compare case-insensitively with whitespace removed, as makeLoginId does (SPEC §14 re-upload matching). */
export const normRoll = (roll: string | null | undefined): string => (roll ?? "").replace(/\s+/g, "").toUpperCase();

export type ExistingStudent = { id: string; role: string; collegeId: string | null; rollNumber: string | null; loginId: string | null };
/**
 * SPEC §14: a row is an existing student only when a CANDIDATE in the same college has the same stored roll number.
 * Login IDs are fixed once issued and are never used to match. If the computed login ID belongs to anyone else, the row is rejected.
 */
export function matchStudent(
  row: { collegeId: string; rollNumber: string; loginId: string },
  byCollegeRoll: ExistingStudent | undefined,
  byLoginId: ExistingStudent | undefined,
): { userId?: string; conflict?: true } {
  const same = byCollegeRoll && byCollegeRoll.role === "CANDIDATE" && byCollegeRoll.collegeId === row.collegeId && normRoll(byCollegeRoll.rollNumber) === normRoll(row.rollNumber) ? byCollegeRoll : undefined;
  if (byLoginId && byLoginId.id !== same?.id) return { conflict: true };
  return same ? { userId: same.id } : {};
}

export const isUniqueViolation = (e: unknown): boolean => typeof e === "object" && e !== null && (e as { code?: unknown }).code === "P2002";

/** Download-counter key: the token's 12-byte IV. Lenient base64url decoding means the token text can be altered without changing it. */
export function tokenCounterKey(token: string): string | null {
  const b = Buffer.from(token, "base64url");
  return b.length < 30 || b[0] !== 1 ? null : b.subarray(1, 13).toString("hex");
}

export type StudentRow = {
  row: number; name: string; rollNumber: string; collegeId: string; collegeCode: string; loginId: string;
  email?: string; department?: string; batch?: string;
  jobRoleIds?: string[]; resumeUrl?: string; // hiring-drives Part 1: set only from a non-empty cell, by HR
  userId?: string; // set when the row updates an existing student (same college + roll number)
};
export type CollegeInfo = { id: string; code: string; departments: string[]; batches: string[] };
export type StudentCtx = {
  revealEmailOwner: boolean; // Super Admin/HR may be told an email is taken; a College Admin gets a neutral message
  college: CollegeInfo; // the one college every row goes to (chosen server-side)
  byCollegeRoll: Map<string, ExistingStudent>; // key: collegeRollKey(collegeId, roll); candidates only
  byLoginId: Map<string, ExistingStudent>; // every user holding one of the sheet's computed login IDs, any role or college
  emailsInUse: Map<string, string>; // lower-case email -> owner's user id
  jobRoles?: KnownRole[]; // hiring-drives Part 1
  hrFields?: boolean; // Super Admin/HR: read the roles and resume link columns; absent or false = ignore them
};
export const collegeRollKey = (collegeId: string, roll: string | null | undefined) => `${collegeId}|${normRoll(roll)}`;
/** Neutral: says nothing about who holds the ID (same wording as the write-time unique-violation message). */
export const ID_IN_USE = "This login ID or email is already in use.";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Names go into emails from the platform, so a name carrying a web address could turn the mailer into a phishing relay. */
export const looksLikeUrl = (name: string) => /:\/\/|www\./i.test(name);

/**
 * Who may have their password reset for a send: never someone mid-attempt, never a name that looks like a URL,
 * and (when the college is not emailed) only students who actually have an email to receive it.
 */
export function splitResetEligible<U extends { name: string; email: string | null; inProgress: boolean }>(
  users: U[], o: { toCollege: boolean },
): { eligible: U[]; skipped: { inProgress: number; noEmail: number; badName: number } } {
  const skipped = { inProgress: 0, noEmail: 0, badName: 0 };
  const eligible = users.filter((x) => {
    if (x.inProgress) { skipped.inProgress++; return false; }
    if (looksLikeUrl(x.name)) { skipped.badName++; return false; }
    if (!o.toCollege && !x.email) { skipped.noEmail++; return false; }
    return true;
  });
  return { eligible, skipped };
}

const MAX_GROUP = 60;

/** Pure row validation. Every row goes to ctx.college. Unknown branches and batches are accepted and reported as new. */
export function validateStudentRows(
  rows: { row: number; cells: Record<string, string> }[],
  ctx: StudentCtx,
): { valid: StudentRow[]; rejected: { row: number; reason: string }[]; newBranches: string[]; newBatches: string[] } {
  const valid: StudentRow[] = [];
  const rejected: { row: number; reason: string }[] = [];
  const { college } = ctx;
  const branches = [...college.departments];
  const batches = [...college.batches];
  const newBranches: string[] = [];
  const newBatches: string[] = [];
  const seenIds = new Set<string>();
  const seenEmails = new Set<string>();
  for (const { row, cells } of rows) {
    const no = (reason: string) => void rejected.push({ row, reason });
    const name = (cells["name"] ?? "").trim();
    const roll = (cells["roll number"] ?? "").trim();
    if (name.length < 2 || name.length > 120) { no("Name is required (2-120 characters)."); continue; }
    if (looksLikeUrl(name)) { no("Name can't contain a web address."); continue; }
    if (!roll || roll.length > 40) { no("Roll number is required (up to 40 characters)."); continue; }
    let loginId: string;
    try { loginId = makeLoginId(college.code, roll); } catch (e) { no((e as Error).message + "."); continue; }
    if (seenIds.has(loginId)) { no(`Duplicate roll number ${roll} in this file.`); continue; }
    const m = matchStudent({ collegeId: college.id, rollNumber: roll, loginId }, ctx.byCollegeRoll.get(collegeRollKey(college.id, roll)), ctx.byLoginId.get(loginId));
    if (m.conflict) { no(ID_IN_USE); continue; }
    const email = (cells["email"] ?? "").trim().toLowerCase() || undefined;
    if (email) {
      if (email.length > 200 || !EMAIL.test(email)) { no("Email address is not valid."); continue; }
      if (seenEmails.has(email)) { no("Duplicate email in this file."); continue; }
      const owner = ctx.emailsInUse.get(email);
      if (owner !== undefined && owner !== m.userId) { no(ctx.revealEmailOwner ? "Email is already used by another account." : "This email can't be used."); continue; }
    }
    const rawDept = (cells["department"] ?? "").trim();
    if (rawDept.length > MAX_GROUP) { no(`Branch is too long (max ${MAX_GROUP}).`); continue; }
    const rawBatch = (cells["batch"] ?? "").trim();
    if (rawBatch.length > MAX_GROUP) { no(`Batch is too long (max ${MAX_GROUP}).`); continue; }
    const department = rawDept ? canonical(rawDept, branches) : undefined;
    const batch = rawBatch ? canonical(rawBatch, batches) : undefined;
    if (department && !branches.includes(department)) { branches.push(department); newBranches.push(department); }
    if (batch && !batches.includes(batch)) { batches.push(batch); newBatches.push(batch); }
    let jobRoleIds: string[] | undefined, resumeUrl: string | undefined;
    if (ctx.hrFields) {
      const roles = parseRoleCell(cells["roles"] ?? "", ctx.jobRoles ?? []);
      if ("error" in roles) { no(roles.error); continue; }
      if (roles.ids.length) jobRoleIds = roles.ids;
      const link = parseResumeUrl(cells["resume link"] ?? "");
      if ("error" in link) { no(link.error); continue; }
      resumeUrl = link.url ?? undefined;
    }
    seenIds.add(loginId);
    if (email) seenEmails.add(email);
    valid.push({ row, name, rollNumber: roll, collegeId: college.id, collegeCode: college.code, loginId, email, department, batch, userId: m.userId, jobRoleIds, resumeUrl });
  }
  return { valid, rejected, newBranches, newBatches };
}

/** roles-upload: a sheet with roll numbers and roles but no names only updates existing students' job roles. */
export const isRolesOnlySheet = (headers: string[]) => headers.includes("roll number") && headers.includes("roles") && !headers.includes("name");

/** roles-upload: match rows to the college's existing students; never creates. Blank roles = leave as is; a repeated roll keeps the later row. */
export function validateRoleRows(
  rows: { row: number; cells: Record<string, string> }[],
  ctx: { collegeId: string; byCollegeRoll: Map<string, ExistingStudent>; jobRoles: KnownRole[] },
): { valid: { row: number; userId: string; roleIds: string[] }[]; rejected: { row: number; reason: string }[]; unchanged: number } {
  const byUser = new Map<string, { row: number; userId: string; roleIds: string[]; roll: string }>();
  const rejected: { row: number; reason: string }[] = [];
  let unchanged = 0;
  for (const { row, cells } of rows) {
    const roll = (cells["roll number"] ?? "").trim();
    if (!roll) { rejected.push({ row, reason: "Roll number is required." }); continue; }
    const s = ctx.byCollegeRoll.get(collegeRollKey(ctx.collegeId, roll));
    if (!s || s.role !== "CANDIDATE") { rejected.push({ row, reason: "No student with this roll number." }); continue; }
    const roles = parseRoleCell(cells["roles"] ?? "", ctx.jobRoles);
    if ("error" in roles) { rejected.push({ row, reason: roles.error }); continue; }
    if (!roles.ids.length) { unchanged++; continue; }
    const prev = byUser.get(s.id);
    if (prev) rejected.push({ row: prev.row, reason: `Roll number ${prev.roll} appears again later in this file; the later row was used.` });
    byUser.delete(s.id); // re-insert so the later row keeps file order
    byUser.set(s.id, { row, userId: s.id, roleIds: roles.ids, roll });
  }
  return { valid: [...byUser.values()].map(({ row, userId, roleIds }) => ({ row, userId, roleIds })), rejected: rejected.sort((a, b) => a.row - b.row), unchanged };
}

/** `students`: whoever has an organisation, for a reader who finds the others on the Experienced tab. A company-made role without Openings finds nobody else. */
export type CandidateFilter = { students?: boolean; q?: string; college?: string; dept?: string; batch?: string; jobRole?: string };

/** The Candidates page filter. Whom they reach always wins over the `college` param; an Organisation Admin has one, so theirs is not read. */
export function candidateWhere(scope: Sight, f: CandidateFilter) {
  const q = f.q?.trim();
  return {
    role: "CANDIDATE" as const,
    AND: [peopleIn(scope)],
    ...(f.students || (scope?.me && !scope.jobs) ? { collegeId: { not: null } } : {}),
    ...(f.college && (!scope || scope.me) ? { collegeId: f.college } : {}),
    ...(f.dept ? { department: f.dept } : {}),
    ...(f.batch ? { batch: f.batch } : {}),
    ...(f.jobRole ? { jobRoles: { some: { roleId: f.jobRole } } } : {}),
    ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" as const } }, { email: { contains: q, mode: "insensitive" as const } }, { rollNumber: { contains: q, mode: "insensitive" as const } }, { loginId: { contains: q, mode: "insensitive" as const } }] } : {}),
  };
}
