/**
 * How field hiring is doing (field-hiring FR-A12): people by stage, how long mandates have been open, and what became of everyone added in the last
 * 12 months. A number and its list ask the same question, so they can't differ. The reader comes first, and reach.ts says whose mandates count.
 */
import { Prisma } from "@prisma/client";
import { isId } from "../access";
import { prisma } from "../db";
import type { FigureRow } from "../home/figures";
import { companyZone, PAGE } from "../people/access";
import type { Day } from "../people/fields";
import { daysBetween } from "../time/calendar";
import { codeOf, FROM, STATUS } from "./mandates";
import { reachOf, within, type Reach, type Reader } from "./reach";
import { OPEN_NOW, staged, STAGE_NAME, STAGES, stagesNow, type Stage } from "./stage";

const NOW_AT = STAGES.filter((s) => s !== "OUT");
/** Days open, up to and including. */
export const AGES = [15, 30, 60, Infinity] as const;
export const ageLabel = (i: number) => (i === 0 ? `Up to ${AGES[0]} days` : AGES[i] === Infinity ? `More than ${AGES[i - 1]} days` : `${AGES[i - 1] + 1} to ${AGES[i]} days`);
export const CUTS = ["recruiter", "agency", "lender", "state"] as const;
export type Cut = (typeof CUTS)[number];
export const STEPS = ["added", "accepted", "visited"] as const;
type Step = (typeof STEPS)[number];
export const STEP_NAME: Record<Step, string> = { added: "Added", accepted: "Offers accepted", visited: "First visits" };
const NONE: Record<Cut, string> = { recruiter: "Added by nobody named", agency: "No agency", lender: "No lender", state: "No state" };

const stagesOf = (r: Reach, zone: string, today: Day) => Prisma.sql`(${staged(zone, Prisma.sql`${OPEN_NOW} AND ${within(r)}`, today)}) s`;

async function openMandates(r: Reach, today: Day) {
  const rows = await prisma.$queryRaw<{ id: string; number: number; lender: string; city: string; openOn: Day; targetOn: Day }[]>`
    SELECT m."id", m."number", l."name" AS lender, c."name" AS city, m."openOn"::text AS "openOn", m."targetOn"::text AS "targetOn" FROM ${FROM} WHERE ${within(r)} AND ${STATUS} = 'OPEN' ORDER BY m."openOn", m."number"`;
  return rows.map((m) => { const days = daysBetween(m.openOn, today); return { ...m, days, age: AGES.findIndex((most) => days <= most) }; });
}

/** Everyone added in the last 12 months, and how far they came. Whoever left since still accepted, and still made a first visit. */
const added = (r: Reach, zone: string, today: Day) => Prisma.sql`(
  SELECT a."id", a."name", m."id" AS "mandateId", m."number", (a."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE ${zone})::date AS "on", true AS added, COALESCE(y.accepted, false) AS accepted, COALESCE(y.visited, false) AS visited,
    d."broughtById" AS recruiter, d."agencyId" AS agency, m."lenderId" AS lender, c."parentId" AS state
  FROM "Mandate" m JOIN "Opening" p ON p."id" = m."openingId" JOIN "Application" a ON a."openingId" = p."id" AND a."sameAsId" IS NULL JOIN "FieldItem" c ON c."id" = m."cityId" LEFT JOIN "FieldDetail" d ON d."applicationId" = a."id"
    LEFT JOIN (SELECT o."driveId", o."candidateId", bool_or(v."answer" IN ('ACCEPTED', 'PAPER')) AS accepted, bool_or(i."offerId" IS NOT NULL) AS visited
      FROM "Mandate" n JOIN "Opening" q ON q."id" = n."openingId" JOIN "Offer" o ON o."driveId" = q."driveId" JOIN "OfferVersion" v ON v."offerId" = o."id" LEFT JOIN "FirstVisit" i ON i."offerId" = o."id" GROUP BY 1, 2) y ON y."driveId" = p."driveId" AND y."candidateId" = a."userId"
  WHERE ${within(r)} AND (a."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE ${zone})::date > ${today}::date - interval '1 year') x`;

export type Conversion = { id: string | null; name: string } & Record<Step, number>;
export type FieldFigures = { stages: { stage: Stage; n: number }[]; ages: { label: string; n: number }[]; pastTarget: number; conversion: Record<Cut, Conversion[]> };

/** How many stand at each stage of an open mandate. Null: field hiring is off, or not theirs. */
export async function fieldStages(u: Reader, today: Day): Promise<FieldFigures["stages"] | null> {
  const r = await reachOf(u);
  if (!r) return null;
  const at = await prisma.$queryRaw<{ stage: Stage; n: number }[]>`SELECT s.stage, count(*)::int AS n FROM ${stagesOf(r, await companyZone(), today)} GROUP BY 1`;
  return (await stagesNow()).filter((s) => s !== "OUT").map((stage) => ({ stage, n: at.find((s) => s.stage === stage)?.n ?? 0 }));
}

export async function fieldFigures(u: Reader, today: Day): Promise<FieldFigures | null> {
  const r = await reachOf(u);
  if (!r) return null;
  const zone = await companyZone();
  const [stages, open, counted] = await Promise.all([
    fieldStages(u, today),
    openMandates(r, today),
    prisma.$queryRaw<({ cut: Cut; id: string | null; name: string | null } & Record<Step, number>)[]>`
      SELECT g.cut, g."id", COALESCE(w."name", f."name") AS name, g.added, g.accepted, g.visited FROM (
        SELECT k.cut, k."id", count(*)::int AS added, count(*) FILTER (WHERE x.accepted)::int AS accepted, count(*) FILTER (WHERE x.visited)::int AS visited
        FROM ${added(r, zone, today)} CROSS JOIN LATERAL (VALUES ('recruiter', x.recruiter), ('agency', x.agency), ('lender', x.lender), ('state', x.state)) k(cut, "id") GROUP BY 1, 2) g
        LEFT JOIN "User" w ON g.cut = 'recruiter' AND w."id" = g."id" LEFT JOIN "FieldItem" f ON g.cut <> 'recruiter' AND f."id" = g."id"
      ORDER BY g.added DESC, name, g."id"`,
  ]);
  const conversion = Object.fromEntries(CUTS.map((cut) => [cut, counted.filter((c) => c.cut === cut).map(({ cut: _, name, ...c }) => ({ ...c, name: name ?? NONE[cut] }))])) as FieldFigures["conversion"];
  return stages && { stages, ages: AGES.map((_, i) => ({ label: ageLabel(i), n: open.filter((m) => m.age === i).length })), pastTarget: open.filter((m) => m.targetOn < today).length, conversion };
}

/** What one number counts, a page at a time. `key` comes from the address: stage:ROUND, age:0, late, or lender:accepted:<id>. Null: no such number, or not theirs. */
export async function figureList(u: Reader, today: Day, key: string, page: number): Promise<{ title: string; rows: FigureRow[]; total: number } | null> {
  const r = await reachOf(u);
  if (!r) return null;
  const [kind, of = "", id = ""] = key.split(":"), skip = (page - 1) * PAGE, zone = await companyZone();

  if (kind === "late" || kind === "age") {
    if (kind === "age" && !/^[0-3]$/.test(of)) return null;
    const rows = (await openMandates(r, today)).filter((m) => (kind === "late" ? m.targetOn < today : m.age === Number(of)));
    return {
      title: kind === "late" ? "Mandates past their target date" : `Mandates open ${ageLabel(Number(of)).toLowerCase()}`, total: rows.length,
      rows: rows.slice(skip, skip + PAGE).map((m) => ({ id: m.id, what: `${m.lender}, ${m.city}`, detail: codeOf(m.number), on: kind === "late" ? m.targetOn : m.openOn, note: kind === "late" ? "Target" : `${m.days} ${m.days === 1 ? "day" : "days"}, since`, href: `/console/mandates/${m.id}` })),
    };
  }

  type Found = { id: string; name: string; mandateId: string; number: number; on: Day };
  let title: string, from: Prisma.Sql, order: Prisma.Sql;
  if (kind === "stage" && NOW_AT.some((s) => s === of)) {
    title = `${STAGE_NAME[of as Stage]}, in open mandates`;
    from = Prisma.sql`(SELECT s."id", s."name", s."mandateId", m."number", s.since AS "on" FROM ${stagesOf(r, zone, today)} JOIN "Mandate" m ON m."id" = s."mandateId" WHERE s.stage = ${of}) z`;
    order = Prisma.sql`z."on", z."id"`;
  } else if (CUTS.some((c) => c === kind) && STEPS.some((s) => s === of) && (id === "none" || isId(id))) {
    const name = id === "none" ? NONE[kind as Cut] : (kind === "recruiter" ? await prisma.user.findUnique({ where: { id }, select: { name: true } }) : await prisma.fieldItem.findUnique({ where: { id }, select: { name: true } }))?.name;
    from = Prisma.sql`(SELECT x."id", x."name", x."mandateId", x."number", x."on"::text AS "on" FROM ${added(r, zone, today)} WHERE ${Prisma.raw(`x.${of}`)} AND ${Prisma.raw(`x.${kind}`)} IS NOT DISTINCT FROM ${id === "none" ? null : id}::text) z`;
    title = `${STEP_NAME[of as Step]}, ${name}`;
    order = Prisma.sql`z."on" DESC, z."id"`;
  } else return null;
  const [rows, [{ n }]] = await Promise.all([
    prisma.$queryRaw<Found[]>`SELECT * FROM ${from} ORDER BY ${order} LIMIT ${PAGE} OFFSET ${skip}`,
    prisma.$queryRaw<[{ n: number }]>`SELECT count(*)::int AS n FROM ${from}`,
  ]);
  if (!n && kind !== "stage") return null; // a name the reader has nothing of isn't given away
  return { title, total: n, rows: rows.map((p) => ({ id: p.id, what: p.name, detail: codeOf(p.number), on: p.on, note: kind === "stage" ? "Since" : "Added", href: `/console/mandates/${p.mandateId}/${p.id}` })) };
}
