/** Who referred whom, and the one check that keeps people from deciding on themselves or someone they referred (openings Part B, BR-4, BR-5). */
import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { isId } from "../access";
import { prisma } from "../db";
import { sameText } from "../groups";
import { Refused, type Actor } from "../people/changes";
import type { Day } from "../people/fields";
import { MAIN_OF_A, stageSql } from "./applicants";
import { holdOpening } from "./openings";
import { OWN_SITE, REFERRED, type Stage } from "./state";

type Db = Pick<typeof prisma, "$queryRaw">;

/* The link */

/** An employee's own link code for each of these jobs, made the first time it is asked for. By opening. */
export async function linksFor(employeeId: string, openingIds: string[]): Promise<Map<string, string>> {
  const read = async () => new Map((await prisma.referral.findMany({ where: { employeeId, openingId: { in: openingIds } }, select: { openingId: true, code: true } })).map((r) => [r.openingId, r.code]));
  const had = await read();
  const missing = openingIds.filter((id) => !had.has(id));
  if (!missing.length) return had;
  await prisma.referral.createMany({ data: missing.map((openingId) => ({ openingId, employeeId, code: randomBytes(16).toString("base64url") })), skipDuplicates: true });
  return read();
}

/** The emails that are employee `e`'s own: work, personal, the one they sign in with, and the one they applied with. */
const emailsOf = Prisma.sql`(SELECT lower(x) AS email FROM unnest(ARRAY[e."workEmail", (SELECT p."personalEmail" FROM "EmployeePrivate" p WHERE p."employeeId" = e."id"), (SELECT u."email" FROM "User" u WHERE u."id" = e."userId"), (SELECT u."email" FROM "Employee" c JOIN "User" u ON u."id" = c."candidateId" WHERE c."id" = e."id")]) x WHERE x IS NOT NULL)`;

/** Whose link this is, for this job. Null for a wrong code, someone who has left, and an applicant (`email`) who is that employee: nobody refers themselves. */
export async function referrerOf(openingId: string, code: unknown, today: Day, email: string | null = null): Promise<{ id: string; name: string } | null> {
  if (typeof code !== "string" || !/^[\w-]{22}$/.test(code)) return null;
  const [found] = await prisma.$queryRaw<{ id: string; name: string }[]>`SELECT e."id", e."name" FROM "Referral" r JOIN employees_as_of(${today}::date) e ON e."id" = r."employeeId"
    WHERE r."code" = ${code} AND r."openingId" = ${openingId} AND e."status" <> 'left' AND (lower(${email}::text) IN ${emailsOf}) IS NOT TRUE`;
  return found ?? null;
}

/* Who gets the referral */

/** The application whose referral stands, of all those of the person whose main one is `lead`: the first that has one (BR-4), unless the person turns out to be that employee. */
const creditSql = (lead: Prisma.Sql) => Prisma.sql`(SELECT r."id" FROM "Application" r JOIN "Employee" e ON e."id" = r."referredById" WHERE (r."id" = ${lead} OR r."sameAsId" = ${lead})
  AND NOT EXISTS (SELECT 1 FROM "Application" g WHERE (g."id" = ${lead} OR g."sameAsId" = ${lead}) AND (lower(g."email") IN ${emailsOf} OR g."userId" IN (e."userId", e."candidateId")))
  ORDER BY r."createdAt", r."id" LIMIT 1)`;

export async function creditFor(leadId: string, db: Db = prisma): Promise<{ id: string; name: string } | null> {
  const [found] = await db.$queryRaw<{ id: string; name: string }[]>`SELECT e."id", e."name" FROM "Application" a JOIN "Employee" e ON e."id" = a."referredById" WHERE a."id" = ${creditSql(Prisma.sql`${leadId}`)}`;
  return found ?? null;
}

/**
 * For the employee: a name and a stage, and nothing else (AC-B1). An application HR marked as the same as another stays "Received", as on its
 * status page: anyone can type someone else's email, and would see how far that person got. Once HR names the referrer, the main one shows.
 */
export const myReferrals = (employeeId: string) => prisma.$queryRaw<{ id: string; name: string; stage: Stage }[]>`
  SELECT a."id", a."name", CASE WHEN a."sameAsId" IS NULL THEN ${stageSql} ELSE 'RECEIVED' END AS stage FROM "Application" a
  WHERE a."referredById" = ${employeeId} AND a."id" = ${creditSql(MAIN_OF_A)} ORDER BY a."createdAt" DESC, a."id"`;

/** HR adds, changes or (with `who` empty) removes it. It is then the only one for this person, so an older one can't come back (FR-B4). */
export async function correctReferrer(actor: Actor, id: string, who: string, why: string): Promise<void> {
  const [text, reason] = [who.trim(), why.trim()];
  if (!reason) throw new Refused("Say why, in a few words.");
  if (reason.length > 500) throw new Refused("Keep the reason to 500 characters.");
  const [to, ...more] = text ? await prisma.employee.findMany({ where: { OR: [{ workEmail: sameText(text) }, { number: sameText(text) }] }, select: { id: true }, take: 2 }) : [];
  if (text && !to) throw new Refused("No employee has that work email or number.");
  if (more.length) throw new Refused("More than one employee has that work email or number. Use the other one.");
  await prisma.$transaction(async (tx) => {
    const found = isId(id) ? await tx.application.findUnique({ where: { id }, select: { openingId: true } }) : null;
    if (!found) throw new Refused("Application not found. Reload the page.");
    await holdOpening(tx, found.openingId);
    await notYours(actor.id, { applications: [id] }, tx);
    const lead = (await tx.application.findUnique({ where: { id }, select: { sameAsId: true } }))?.sameAsId ?? id;
    const from = (await creditFor(lead, tx))?.id ?? null;
    await tx.application.updateMany({ where: { OR: [{ id: lead }, { sameAsId: lead }] }, data: { referredById: null } });
    const { source } = await tx.application.findUniqueOrThrow({ where: { id: lead }, select: { source: true } });
    // The numbers by source follow. Where someone came from before is in the log.
    await tx.application.updateMany({ where: { id: lead }, data: { referredById: to?.id ?? null, ...(to ? { source: REFERRED } : source === REFERRED && { source: OWN_SITE }) } });
    if (to && !(await creditFor(lead, tx))) throw new Refused("That is the applicant. Nobody can refer themselves.");
    await tx.auditLog.create({ data: { actorId: actor.id, action: "application.referrer", entity: "application", entityId: lead, meta: { from, to: to?.id ?? null, reason, source } } });
  });
}

/* Not on your own */

type Who = { applications: string[] } | { users: string[] };
/**
 * Which of these applications, or candidate accounts, are the signed-in person's own or of someone they referred. It follows the person, by account
 * and by email, so another application of theirs, or an account nobody has moved them into yet, is no way round it.
 */
export async function yours(userId: string, who: Who, db: Db = prisma): Promise<{ id: string; name: string; own: boolean }[]> {
  return db.$queryRaw`
    WITH me AS MATERIALIZED (SELECT e.* FROM "Employee" e JOIN "User" u ON u."id" = ${userId} WHERE e."userId" = u."id" OR lower(e."workEmail") = lower(u."email")),
      emails AS MATERIALIZED (SELECT lower(u."email") AS email FROM "User" u WHERE u."id" = ${userId} AND u."email" IS NOT NULL UNION SELECT x.email FROM me e, LATERAL ${emailsOf} x),
      accounts AS MATERIALIZED (SELECT "userId" AS id FROM me WHERE "userId" IS NOT NULL UNION SELECT "candidateId" FROM me WHERE "candidateId" IS NOT NULL),
      mine AS MATERIALIZED (SELECT m."id", m."sameAsId", m."userId", lower(m."email") AS email, (lower(m."email") IN (SELECT email FROM emails) OR m."userId" IN (SELECT id FROM accounts)) IS TRUE AS own
        FROM "Application" m WHERE m."referredById" IN (SELECT "id" FROM me) OR lower(m."email") IN (SELECT email FROM emails) OR m."userId" IN (SELECT id FROM accounts)),
      all_of_them AS (SELECT a."id", a."name", a."userId", lower(a."email") AS email, m.own FROM "Application" a
        JOIN mine m ON lower(a."email") = m.email OR a."userId" = m."userId" OR COALESCE(a."sameAsId", a."id") = COALESCE(m."sameAsId", m."id"))
    ${"applications" in who
      ? Prisma.sql`SELECT DISTINCT ON (t."id") t."id", t."name", t.own FROM all_of_them t WHERE t."id" = ANY(${who.applications}) ORDER BY t."id", t.own DESC`
      : Prisma.sql`SELECT DISTINCT ON (u."id") u."id", u."name", t.own FROM "User" u
          JOIN (SELECT "userId", email, own FROM all_of_them UNION ALL SELECT id, NULL, true FROM accounts UNION ALL SELECT NULL, email, true FROM emails) t ON t."userId" = u."id" OR t.email = lower(u."email")
          WHERE u."role" = 'CANDIDATE' AND u."id" = ANY(${who.users}) ORDER BY u."id", t.own DESC`}`;
}

/** Why this person can't decide on these, or null when they can. */
export async function whyNotYours(userId: string, who: Who, db: Db = prisma): Promise<string | null> {
  const [first, ...rest] = await yours(userId, who, db);
  if (!first) return null;
  if (first.own) return "This is your own application. Someone else in HR has to decide.";
  return `You referred ${first.name}${rest.length ? `, and ${rest.length} more of these are yours too` : ""}. Someone else in HR has to decide.`;
}
/** Refuses when any of these is theirs. Every action that decides about someone calls this or the one above (AC-B2). */
export async function notYours(userId: string, who: Who, db: Db = prisma): Promise<void> {
  const why = await whyNotYours(userId, who, db);
  if (why) throw new Refused(why);
}
