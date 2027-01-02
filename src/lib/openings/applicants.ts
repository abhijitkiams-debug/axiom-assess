/** The people who applied: where each stands, and what HR does with them (openings, DESIGN sections 2 and 5). */
import { createHash, randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { isId } from "../access";
import { factsOf } from "../candidates/facts";
import { FIELDS, formOf, KIND_LABEL, showAnswer } from "../candidates/form";
import { fromKept, sectionsOf, sectionText } from "../candidates/profile";
import { openPay } from "../candidates/told";
import { companyId, prisma } from "../db";
import { Refused, type Actor, type Tx } from "../people/changes";
import { todayIn, type Day } from "../people/fields";
import { PLAN } from "../plan/rules";
import { writeBook } from "../sheets";
import { holdOpening } from "./openings";
import { creditFor, notYours } from "./referrals";
import { isReason, REASONS, STAGE_LABEL, STAGES, type Reason, type Stage } from "./state";

/** Of a status link's code. Only this is kept. */
export const fingerprint = (code: string) => createHash("sha256").update(code).digest("hex");

/** The main application of `a`'s person. Not COALESCE: under the company lock Postgres then reads the whole table for each row instead of using the index. */
export const MAIN_OF_A = Prisma.sql`CASE WHEN a."sameAsId" IS NULL THEN a."id" ELSE a."sameAsId" END`;

/**
 * Where application `a` stands: the one rule for the status page, HR's list and its numbers. For HR, an application marked as the same person's
 * stands where that person's does; its own status page never says so (apply.ts). An offer counts only once it was approved: before that, nobody may tell that it exists.
 */
export const stageSql = Prisma.sql`(SELECT CASE
    WHEN m."withdrawnAt" IS NOT NULL THEN 'WITHDREW'
    WHEN m."stoppedAt" IS NOT NULL THEN 'NOT_GOING_AHEAD'
    WHEN m."movedAt" IS NULL THEN 'RECEIVED'
    ELSE COALESCE((SELECT CASE WHEN f."state" IN ('DECLINED', 'EXPIRED', 'WITHDRAWN', 'NO_SHOW') THEN 'NOT_GOING_AHEAD' ELSE 'OFFER' END
      FROM "Offer" f JOIN "Opening" p ON p."driveId" = f."driveId"
      WHERE p."id" = m."openingId" AND f."candidateId" = m."userId" AND EXISTS (SELECT 1 FROM "OfferVersion" v WHERE v."offerId" = f."id" AND v."approvedAt" IS NOT NULL)
      ORDER BY f."createdAt" DESC, f."id" LIMIT 1), 'IN_PROGRESS') END
  FROM "Application" m WHERE m."id" = ${MAIN_OF_A})`;

export async function stagesOf(ids: string[], db: Pick<typeof prisma, "$queryRaw"> = prisma): Promise<Map<string, Stage>> {
  const rows = await db.$queryRaw<{ id: string; stage: Stage }[]>`SELECT a."id", ${stageSql} AS stage FROM "Application" a WHERE a."id" = ANY(${ids})`;
  return new Map(rows.map((r) => [r.id, r.stage]));
}

/** Everyone in a job who has had no answer, those selected but without an approved offer included, longest waiting first (hiring-plan AC-8). */
export const undecided = (openingId: string, db: Pick<typeof prisma, "$queryRaw"> = prisma) => db.$queryRaw<{ id: string }[]>`
  SELECT a."id" FROM "Application" a WHERE a."openingId" = ${openingId} AND a."sameAsId" IS NULL AND ${stageSql} IN ('RECEIVED', 'IN_PROGRESS') ORDER BY a."createdAt", a."id"`;

/* The list */

/** On one page, and moved in one press. */
export const AT_ONCE = 100;
/** `step` and `reason` come from a number on the job's page (numbers.ts). */
export type Filter = { openingId: string; q: string; stage: Stage | "all"; source: string; step?: string; reason?: Reason | ""; told?: Record<string, string> };
export type Row = { id: string; name: string; email: string | null; phone: string | null; source: string; createdAt: Date; stage: Stage; reason: Reason | null; userId: string | null; link: string | null; note: string | null; applied: number; twin: { id: string; name: string } | null };

/** Days, as the form offers them. */
export const NOTICE_MOST = ["0", "15", "30", "60", "90"];
/** What they told in the form, as the address carries it: these, and “a_” with a question's key for its answer. Anything else is dropped. */
function toldIn(s: Record<string, unknown>): Record<string, string> {
  const fine = (k: string, v: string) => (k === "kind" ? Object.hasOwn(KIND_LABEL, v) : k === "years" ? /^\d{1,2}$/.test(v) : k === "notice" ? NOTICE_MOST.includes(v) : k === "city" || k === "skill" || /^a_[\w-]{1,64}$/.test(k));
  return Object.fromEntries(Object.entries(s).flatMap(([k, v]) => { const said = typeof v === "string" ? v.trim().slice(0, 200) : ""; return said && fine(k, said) ? [[k, said]] : []; }).slice(0, 40));
}
/** From a page's address, whatever was typed there. */
export const filterFrom = (openingId: string, s: Record<string, unknown>): Filter => ({
  told: toldIn(s),
  step: typeof s.step === "string" && /^(moved|offered|accepted|joined|round:[\w-]{1,64})$/.test(s.step) ? s.step : "", reason: isReason(s.reason) ? s.reason : "",
  openingId, q: typeof s.q === "string" ? s.q.slice(0, 120) : "", stage: STAGES.find((x) => x === s.stage) ?? "all", source: typeof s.source === "string" && s.source ? s.source.slice(0, 60) : "all",
});

/** The last ten digits, so +91 and a leading 0 make no difference. */
export const phoneOf =(t: Prisma.Sql) => Prisma.sql`NULLIF(right(regexp_replace(${t}."phone", '[^0-9]', '', 'g'), 10), '')`;
const [A, B] = [Prisma.sql`a`, Prisma.sql`b`];
/** `b` may be the same person as `a`. Only pointed out: a family may share a phone, so HR decides. */
const alike = Prisma.sql`(lower(b."email") = lower(a."email") OR ${phoneOf(B)} = ${phoneOf(A)})`;

const offerWhere = (rule: Prisma.Sql) => Prisma.sql`EXISTS (SELECT 1 FROM "Offer" f JOIN "Opening" p ON p."driveId" = f."driveId" WHERE p."id" = a."openingId" AND f."candidateId" = a."userId" AND ${rule})`;
/** Whether application `a` passed this round. Turning down a Selected person writes over the last round's decision, so what it was counts too (deciding.ts, `stopAt`). */
export const passedSql = (round: Prisma.Sql) => Prisma.sql`((a."decisionWas"->>'roundId' = ${round} AND a."decisionWas"->>'passed' = 'true') IS TRUE OR EXISTS (SELECT 1 FROM "RoundDecision" d WHERE d."roundId" = ${round} AND d."userId" = a."userId" AND d."decision" IN ('SHORTLISTED', 'PASS')))`;
/** Whether application `a` got this far, whatever came of it later: the one rule for a number and the list it opens (AC-B3). */
export function stepSql(step = ""): Prisma.Sql {
  if (step === "moved") return Prisma.sql`a."movedAt" IS NOT NULL`;
  if (step.startsWith("round:")) return passedSql(Prisma.sql`${step.slice(6)}`);
  if (step === "offered") return offerWhere(Prisma.sql`EXISTS (SELECT 1 FROM "OfferVersion" v WHERE v."offerId" = f."id" AND v."approvedAt" IS NOT NULL)`);
  if (step === "accepted") return offerWhere(Prisma.sql`EXISTS (SELECT 1 FROM "OfferVersion" v WHERE v."offerId" = f."id" AND v."answer" IN ('ACCEPTED', 'PAPER'))`);
  if (step === "joined") return offerWhere(Prisma.sql`f."state" = 'JOINED'`);
  return Prisma.sql`true`;
}

const holds = (t: Prisma.Sql, words: string) => Prisma.sql`strpos(lower(${t}), ${words.toLowerCase()}) > 0`;
/** Who never was asked something isn't among those who said it. */
function toldSql([k, v]: [string, string]): Prisma.Sql {
  if (k === "kind") return Prisma.sql`a."kind" = ${v}`;
  if (k === "years") return Prisma.sql`a."years" >= ${Number(v)}`;
  if (k === "notice") return Prisma.sql`COALESCE((a."profile"->>'lastDay')::date - current_date, a."noticeDays") <= ${Number(v)}`; // who is serving it has fewer days left each day
  if (k === "city") return holds(Prisma.sql`a."city"`, v);
  if (k === "skill") return holds(Prisma.sql`concat_ws(' ', ${Prisma.join(["$.skills[*]", "$.itSkills[*].name", "$.jobs[*].skills[*]"].map((path) => Prisma.sql`jsonb_path_query_array(a."profile", ${path}::jsonpath)`))})`, v);
  // Yes or no, one choice, or one of several: each is kept in its own shape.
  const as = [...(v === "yes" ? [true] : v === "no" ? [false] : []), v, [v]].map((value) => JSON.stringify([{ id: k.slice(2), value }]));
  return Prisma.sql`a."answers" @> ANY(${as}::jsonb[])`;
}

/** One line per person: an application HR marked as the same as another is counted with that one. */
export function matching({ openingId, q, source, step, reason, told = {} }: Filter) {
  const words = q.trim().toLowerCase();
  const digits = q.replace(/\D/g, "");
  const found = !words ? Prisma.empty : Prisma.sql`AND (strpos(lower(a."name"), ${words}) > 0 OR strpos(lower(a."email"), ${words}) > 0
    OR ${digits.length >= 4 && /^[+\d\s().-]+$/.test(words)} AND strpos(regexp_replace(a."phone", '[^0-9]', '', 'g'), ${digits}) > 0)`;
  return Prisma.sql`SELECT a.*, ${stageSql} AS stage FROM "Application" a WHERE a."openingId" = ${openingId} AND a."sameAsId" IS NULL ${source === "all" ? Prisma.empty : Prisma.sql`AND a."source" = ${source}`} ${found}
    AND ${Prisma.join([stepSql(step), ...Object.entries(told).map(toldSql)], " AND ")} ${reason ? Prisma.sql`AND a."reason" = ${reason}` : Prisma.empty}`;
}
const rowsOf = (x: Filter, limit: Prisma.Sql) => prisma.$queryRaw<Omit<Row, "twin">[]>`
  SELECT a."id", a."name", a."email", a."phone", a."source", a."createdAt", a.stage, a."reason", a."userId", a."link", a."note",
    (SELECT count(*)::int FROM "Application" o WHERE o."id" = a."id" OR o."sameAsId" = a."id") AS applied
  FROM (${matching(x)}) a
  ${x.stage === "all" ? Prisma.empty : Prisma.sql`WHERE a.stage = ${x.stage}`} ORDER BY a."createdAt" DESC, a."id" ${limit}`;

/** Who each of these may be the same person as in this job, by the rule of `alike`. Emails and phones are worked out once each, not once per pair: a job may have thousands. */
const twinsOf = (openingId: string, ids: string[]) => prisma.$queryRaw<{ of: string; id: string; name: string }[]>`
  WITH k AS MATERIALIZED (SELECT a."id", a."name", a."createdAt", lower(a."email") AS email, ${phoneOf(A)} AS phone FROM "Application" a WHERE a."openingId" = ${openingId} AND a."sameAsId" IS NULL)
  SELECT a."id" AS "of", t."id", t."name" FROM k a, LATERAL (SELECT b."id", b."name" FROM k b WHERE b."id" <> a."id" AND (b.email = a.email OR b.phone = a.phone) ORDER BY b."createdAt", b."id" LIMIT 1) t
  WHERE a."id" = ANY(${ids})`;

export async function listApplicants(x: Filter & { page: number }) {
  const [rows, counts, sources] = await Promise.all([
    rowsOf(x, Prisma.sql`LIMIT ${AT_ONCE} OFFSET ${(x.page - 1) * AT_ONCE}`),
    prisma.$queryRaw<{ stage: Stage; n: number }[]>`SELECT stage, count(*)::int AS n FROM (${matching(x)}) a GROUP BY stage`,
    prisma.application.findMany({ where: { openingId: x.openingId, sameAsId: null }, distinct: ["source"], orderBy: { source: "asc" }, select: { source: true } }),
  ]);
  const twins = new Map((await twinsOf(x.openingId, rows.map((r) => r.id))).map((t) => [t.of, { id: t.id, name: t.name }]));
  return {
    rows: rows.map((r): Row => ({ ...r, twin: twins.get(r.id) ?? null })),
    total: counts.reduce((n, c) => n + (x.stage === "all" || c.stage === x.stage ? c.n : 0), 0),
    stages: Object.fromEntries(counts.map((c) => [c.stage, c.n])) as Partial<Record<Stage, number>>, sources: sources.map((s) => s.source),
  };
}

const TOLD = ["Fresher or experienced", "Years of experience", "Current title", "Current company", "Current city", "Notice period", ...FIELDS.map((f) => f.label), "Expected salary a year"];
/** What one of them told, by its column. A question stands under the words it was asked in. */
function toldBy(a: Parameters<typeof factsOf>[0] & Parameters<typeof openPay>[0] & { kind: string | null; profile: unknown; answers: unknown }, pay: boolean) {
  const facts = factsOf(a), p = fromKept({ ...a, ...facts, name: "", email: null, phone: null, link: null, note: null, updated: null }, { form: formOf([], null), pay: null, resume: null });
  const out = new Map<string, string | number | null>([["Fresher or experienced", p.kind && KIND_LABEL[p.kind]], ["Years of experience", facts.years], ["Current title", p.title], ["Current company", p.company], ["Current city", p.city], ["Notice period", p.notice], ["Expected salary a year", pay ? openPay(a) : null]]);
  for (const s of sectionsOf(p)) if (s.key !== "answers") out.set(s.title, sectionText(s));
  const asked = new Map<string, string>();
  for (const q of p.answers) asked.set(q.words, [asked.get(q.words), showAnswer(q)].filter(Boolean).join("; "));
  return { out, asked };
}

/** The list as a spreadsheet, logged before it is handed over (BR-9). What nobody told has no column. `pay`: whether the reader may see what people hope to earn. */
export async function exportApplicants(actor: Actor, x: Filter, pay = false): Promise<Buffer> {
  const [rows, { timeZone }, kept] = await Promise.all([rowsOf(x, Prisma.empty), prisma.company.findUniqueOrThrow({ where: { id: companyId() }, select: { timeZone: true } }),
    prisma.application.findMany({ where: { openingId: x.openingId }, select: { id: true, kind: true, years: true, company: true, title: true, city: true, noticeDays: true, profile: true, answers: true, expectedPay: pay } })]);
  const told = new Map(kept.map((a) => [a.id, toldBy({ ...a, expectedPay: a.expectedPay ?? null }, pay)])), of = rows.map((r) => told.get(r.id));
  const has = (k: string) => of.some((t) => (t?.out.get(k) ?? "") !== ""), extra = of.flatMap((t) => [...(t?.out.keys() ?? [])]);
  const columns = [...new Set([...TOLD, ...extra])].filter(has), questions = [...new Set(of.flatMap((t) => [...(t?.asked.keys() ?? [])]))];
  await prisma.auditLog.create({ data: { actorId: actor.id, action: "application.export", entity: "opening", entityId: x.openingId, meta: { people: rows.length, ...(columns.includes("Expected salary a year") && { expectedPay: true }) } } });
  return writeBook([{ name: "Sheet1", columns: ["Name", "Email", "Phone", "Applied on", "Source", "Stage", "Reason", "Link", "Note", ...columns, ...questions], rows: rows.map((r, i) => [
    r.name, r.email ?? "", r.phone ?? "", todayIn(timeZone, r.createdAt), r.source, STAGE_LABEL[r.stage], r.reason ? REASONS[r.reason] : "", r.link ?? "", r.note ?? "",
    ...columns.map((c) => of[i]?.out.get(c) ?? ""), ...questions.map((q) => of[i]?.asked.get(q) ?? ""),
  ]) }]);
}

/* One applicant */

/** Everything HR sees about one, or null. `alike` are other applications that may be the same person's, here or for another job. */
export async function applicantFor(id: string, today: Day) {
  const a = isId(id) ? await prisma.application.findUnique({
    where: { id },
    include: { opening: { select: { state: true, driveId: true, takes: true, drive: { select: { title: true, movesPausedAt: true } } } }, file: { select: { name: true, size: true } }, sameAs: { select: { id: true, name: true } }, user: { select: { name: true, loginId: true, email: true } } },
  }) : null;
  if (!a) return null;
  const [referrer, stages, others, works, staff] = await Promise.all([
    creditFor(a.sameAsId ?? a.id),
    stagesOf([a.id]),
    prisma.$queryRaw<{ id: string; name: string; openingId: string; title: string; createdAt: Date; sameAsId: string | null; stage: Stage; movedAt: Date | null }[]>`
      SELECT b."id", b."name", b."openingId", d."title", b."createdAt", b."sameAsId", b."movedAt", (SELECT s.stage FROM (SELECT ${stageSql} AS stage FROM "Application" a WHERE a."id" = b."id") s) AS stage
      FROM "Application" a JOIN "Application" b ON b."id" <> a."id" AND (${alike} OR b."sameAsId" = a."id" OR b."id" = a."sameAsId" OR b."userId" = a."userId")
      JOIN "Opening" p ON p."id" = b."openingId" JOIN "Drive" d ON d."id" = p."driveId" WHERE a."id" = ${a.id} ORDER BY b."createdAt" DESC, b."id" LIMIT 50`,
    a.email ? prisma.$queryRaw<unknown[]>`SELECT 1 FROM employees_as_of(${today}::date) e LEFT JOIN "EmployeePrivate" p ON p."employeeId" = e."id"
      WHERE e."status" <> 'left' AND (lower(e."workEmail") = lower(${a.email}) OR lower(p."personalEmail") = lower(${a.email})) LIMIT 1` : [],
    prisma.user.findMany({ where: { id: { in: [a.addedById, a.movedById, a.stoppedById].flatMap((x) => x ?? []) } }, select: { id: true, name: true } }),
  ]);
  return { ...a, referrer, reason: a.reason as Reason | null, stage: stages.get(a.id)!, alike: others, worksHere: works.length > 0, by: (who: string | null) => who === PLAN ? "the hiring plan" : staff.find((u) => u.id === who)?.name ?? "someone who has left" };
}
export type Applicant = NonNullable<Awaited<ReturnType<typeof applicantFor>>>;

const logged = (tx: Tx, actor: Actor, action: string, id: string, meta: Prisma.InputJsonObject = {}) =>
  tx.auditLog.create({ data: { actorId: actor.id, action: `application.${action}`, entity: "application", entityId: id, meta } });

/** HR adds the email of someone they entered by phone. One the person gave themselves stays as they gave it. */
export async function setEmail(actor: Actor, id: string, email: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await notYours(actor.id, { applications: [id] }, tx); // it settles whose account they enter with
    const before = await creditFor(id, tx);
    const { count } = await tx.application.updateMany({ where: { id, email: null, movedAt: null }, data: { email } });
    if (!count) throw new Refused("This application already has an email. Reload the page.");
    if (before && !(await creditFor(id, tx))) throw new Refused(`That is the email of ${before.name}, who referred them. Check it, or correct the referral first.`);
    await logged(tx, actor, "email", id);
  });
}

/** Two applications are one person's (BR-4): `other` counts with `keep` from now on. Its own status link says nothing of `keep`'s. */
export async function samePerson(actor: Actor, keepId: string, otherId: string): Promise<void> {
  if (keepId === otherId) throw new Refused("That is the same application.");
  await prisma.$transaction(async (tx) => {
    const found = await tx.application.findUnique({ where: { id: keepId }, select: { openingId: true } });
    if (!found) throw new Refused("Application not found. Reload the page.");
    await holdOpening(tx, found.openingId);
    await notYours(actor.id, { applications: [keepId, otherId] }, tx);
    const [keep, other] = await Promise.all([keepId, otherId].map((id) => tx.application.findFirst({ where: { id, openingId: found.openingId }, select: { sameAsId: true, movedAt: true, withdrawnAt: true } })));
    if (!keep || !other) throw new Refused("Both applications need to be for this job.");
    if (other.movedAt) throw new Refused("That one is already in the rounds, so keep it and mark the other.");
    if (keep.sameAsId || other.sameAsId || keep.withdrawnAt) throw new Refused("One of these has changed since. Reload the page.");
    await tx.application.updateMany({ where: { OR: [{ id: otherId }, { sameAsId: otherId }] }, data: { sameAsId: keepId } });
    await logged(tx, actor, "same", otherId, { as: keepId });
  });
}

export async function notSamePerson(actor: Actor, id: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await notYours(actor.id, { applications: [id] }, tx);
    const { count } = await tx.application.updateMany({ where: { id, sameAsId: { not: null } }, data: { sameAsId: null } });
    if (!count) throw new Refused("This has changed since. Reload the page.");
    await logged(tx, actor, "same", id, { as: null });
  });
}

/** Junk, gone for good with what was marked as the same. Nobody who has been in the rounds: they are turned down instead. */
export async function deleteApplicants(actor: Actor, openingId: string, ids: string[]): Promise<number> {
  return prisma.$transaction(async (tx) => {
    await holdOpening(tx, openingId);
    await notYours(actor.id, { applications: ids }, tx);
    const gone = await tx.application.findMany({ where: { id: { in: ids }, openingId, movedAt: null, sameAsId: null }, select: { id: true } });
    const which = gone.map((a) => a.id);
    await tx.application.deleteMany({ where: { OR: [{ id: { in: which } }, { sameAsId: { in: which } }] } });
    await tx.auditLog.createMany({ data: which.map((entityId) => ({ actorId: actor.id, action: "application.delete", entity: "application", entityId, meta: { openingId } })) });
    return which.length;
  });
}

/** For someone who lost theirs. The old link stops working, and this one is shown once. */
export async function newStatusLink(actor: Actor, id: string): Promise<string> {
  const code = randomBytes(32).toString("base64url");
  await prisma.$transaction(async (tx) => {
    await notYours(actor.id, { applications: [id] }, tx); // whoever holds it can withdraw for them
    const { count } = await tx.application.updateMany({ where: { id }, data: { statusHash: fingerprint(code), linkById: actor.id } }); // so it can't choose a password: HR has seen it
    if (!count) throw new Refused("Application not found. Reload the page.");
    await tx.auditLog.create({ data: { actorId: actor.id, action: "application.link", entity: "application", entityId: id } });
  });
  return code;
}
