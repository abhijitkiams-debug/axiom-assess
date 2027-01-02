/**
 * Everyone who may be hired, in one list (experienced-candidates FR-5). One row a person: with an account, whatever they applied for; without one, an email and
 * a name together. People of a mandate are on the mandate's own page until they have an account.
 */
import { Prisma } from "@prisma/client";
import { manages, sees } from "../access";
import { prisma } from "../db";
import { stagesOf } from "../openings/applicants";
import { allOpenings, openingsOf } from "../openings/reach";
import type { Stage } from "../openings/state";
import { PAGE } from "../people/access";
import type { SessionUser } from "../session";
import { sightOf } from "../sight";
import { factsOf, NO_FACTS, type Facts } from "./facts";

export type Tab = "all" | "experienced";
export type Row = { kind: "account" | "applied" | "waiting"; id: string; name: string; email: string | null; phone: string | null; student: boolean; organisation: string | null; active: boolean; href: string; fresher: boolean; facts: Facts; jobs: { id: string; href: string; title: string; stage: Stage }[] };
type Found = { kind: Row["kind"]; id: string; ids: string[]; name: string; email: string | null; phone: string | null; student: boolean; organisation: string | null; active: boolean };

/** Experienced people are for whoever sees openings; students alone have their own page (candidateWhere). */
export const seesExperienced = (u: Pick<SessionUser, "role" | "staff">) => sees(u, "OPENINGS");

/** Which of the two kinds somebody may add: students as the upload always asked, the others in openings they manage (BR-5). */
export const addsOf = (u: Pick<SessionUser, "role" | "staff">) => ({ students: u.role === "COLLEGE_ADMIN" || manages(u, "CANDIDATES"), experienced: manages(u, "OPENINGS") });

export async function listCandidates(u: SessionUser, { tab, q, page, size = PAGE }: { tab: Tab; q: string; page: number; size?: number }): Promise<{ rows: Row[]; total: number }> {
  if (!seesExperienced(u)) return { rows: [], total: 0 };
  const s = sightOf(u);
  const inReach = s?.openings ? Prisma.sql`a."openingId" = ANY(${s.openings})` : s ? Prisma.sql`NOT EXISTS (SELECT 1 FROM "Mandate" m WHERE m."openingId" = a."openingId")` : Prisma.sql`true`;
  const inJob = Prisma.sql`EXISTS (SELECT 1 FROM "Application" a WHERE a."userId" = u."id" AND ${inReach})`;
  // The same people as peopleIn (sight.ts), which a test compares.
  const reached = !s || (!s.organisations && !s.openings) ? Prisma.sql`true` : Prisma.sql`(${s.organisations ? Prisma.sql`u."collegeId" = ANY(${s.organisations})` : Prisma.sql`u."collegeId" IS NOT NULL`} OR ${inJob})`;
  const words = q.trim().toLowerCase(), digits = q.replace(/\D/g, ""), isPhone = digits.length >= 4 && /^[+\d\s().-]+$/.test(words);
  const hit = (phone: Prisma.Sql, ...cols: Prisma.Sql[]) => (!words ? Prisma.sql`true` : Prisma.sql`COALESCE(${Prisma.join([...cols.map((c) => Prisma.sql`strpos(lower(${c}), ${words}) > 0`), ...(isPhone ? [Prisma.sql`strpos(regexp_replace(${phone}, '[^0-9]', '', 'g'), ${digits}) > 0`] : [])], " OR ")}, false)`);
  const who = (t: Prisma.Sql) => Prisma.sql`lower(${t}."email") || ' ' || lower(${t}."name")`, [A, P, U] = ["a", "p", "u"].map((t) => Prisma.raw(t));
  // `own` has a page of its own, so each is a row. What the same person applied for meanwhile joins it, or is a row when there is none.
  const everyone = Prisma.sql`
    WITH own AS MATERIALIZED (
      SELECT 'account' AS kind, u."id", u."name", u."email", c."phone", u."collegeId" IS NOT NULL AS student, o."name" AS organisation, u."active", ${who(U)} AS who,
        ${hit(Prisma.sql`c."phone"`, Prisma.sql`u."name"`, Prisma.sql`u."email"`, Prisma.sql`u."rollNumber"`, Prisma.sql`u."loginId"`)} AS hit, ${tab === "all" ? Prisma.sql`true` : Prisma.sql`(u."collegeId" IS NULL OR ${inJob})`} AS here
        FROM "User" u LEFT JOIN "CandidateProfile" c ON c."userId" = u."id" LEFT JOIN "College" o ON o."id" = u."collegeId" WHERE u."role" = 'CANDIDATE' AND ${reached}
      ${allOpenings(u, "SEE") ? Prisma.sql`UNION ALL SELECT 'waiting', p."id", p."name", p."email", p."phone", false, NULL, true, ${who(P)}, ${hit(Prisma.sql`p."phone"`, Prisma.sql`p."name"`, Prisma.sql`p."email"`)}, true FROM "Prospect" p` : Prisma.empty}),
    applied AS MATERIALIZED (
      SELECT COALESCE(${who(A)}, a."id") AS who, min(a."id") AS id, array_agg(a."id") AS ids, min(a."name") AS name, min(a."email") AS email, min(a."phone") AS phone, bool_or(${hit(Prisma.sql`a."phone"`, Prisma.sql`a."name"`, Prisma.sql`a."email"`)}) AS hit
        FROM "Application" a WHERE a."userId" IS NULL AND a."sameAsId" IS NULL AND ${inReach} AND NOT EXISTS (SELECT 1 FROM "Mandate" m WHERE m."openingId" = a."openingId") GROUP BY 1)
    SELECT o.kind, o."id", COALESCE(j.ids, '{}') AS ids, o."name", o."email", o."phone", o.student, o.organisation, o."active" FROM own o LEFT JOIN applied j ON j.who = o.who WHERE (o.hit OR j.hit) AND (o.here OR j.who IS NOT NULL)
    UNION ALL SELECT 'applied', j.id, j.ids, j.name, j.email, j.phone, false, NULL, true FROM applied j WHERE j.hit AND NOT EXISTS (SELECT 1 FROM own o WHERE o.who = j.who)`;
  const [found, [{ total }]] = await Promise.all([
    prisma.$queryRaw<Found[]>`SELECT * FROM (${everyone}) x ORDER BY lower(x."name"), x."id" LIMIT ${size} OFFSET ${(page - 1) * size}`,
    prisma.$queryRaw<{ total: number }[]>`SELECT count(*)::int AS total FROM (${everyone}) x`,
  ]);

  const of = (k: Row["kind"]) => found.filter((f) => f.kind === k).map((f) => f.id);
  const facts = { kind: true, years: true, company: true, title: true, city: true, noticeDays: true } as const;
  const [applied, waiting] = await Promise.all([
    prisma.application.findMany({
      where: { sameAsId: null, opening: openingsOf(u), OR: [{ userId: { in: of("account") } }, { id: { in: found.flatMap((f) => f.ids) } }] },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }], select: { id: true, userId: true, openingId: true, ...facts, opening: { select: { drive: { select: { title: true } } } } },
    }),
    prisma.prospect.findMany({ where: { id: { in: of("waiting") } }, select: { id: true, ...facts } }),
  ]);
  const stages = await stagesOf(applied.map((a) => a.id));
  const rows = found.map(({ ids, ...f }): Row => {
    const mine = applied.filter((a) => a.userId === f.id || ids.includes(a.id));
    const told = f.kind === "waiting" ? waiting.find((w) => w.id === f.id) : mine.find((a) => a.kind || a.years !== null || a.noticeDays !== null || a.company || a.title || a.city);
    return {
      ...f, fresher: told?.kind === "FRESHER", facts: told ? factsOf(told) : NO_FACTS, jobs: mine.map((a) => ({ id: a.id, href: `/console/openings/${a.openingId}/${a.id}`, title: a.opening.drive.title, stage: stages.get(a.id)! })),
      href: f.kind === "account" ? `/console/candidates/${f.id}` : f.kind === "waiting" ? `/console/candidates/waiting/${f.id}` : `/console/openings/${mine[0]?.openingId}/${mine[0]?.id}`,
    };
  });
  return { rows, total };
}
