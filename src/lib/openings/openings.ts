/**
 * Every write to an opening, and its state by date (openings, DESIGN section 2). It runs on a drive without colleges, which holds its title
 * and role (ADR-009). A write holds the opening's row, so of two at once the second sees what the first did.
 */
import type { Prisma } from "@prisma/client";
import { isId } from "../access";
import { KIND_LABEL, WORK_MODES } from "../candidates/form";
import { unnamed } from "../company";
import { companyId, prisma } from "../db";
import { PAGE } from "../people/access";
import { Refused, type Actor, type Tx } from "../people/changes";
import { FIELD_LABEL, isDay, toDay, TYPE_LABEL, type Day, type EmploymentType, type Kind } from "../people/fields";
import { copyPlan } from "../plan/plans";
import { undecided } from "./applicants";
import { OPENING_LABEL, type OpeningState } from "./state";

export type OpeningInput = {
  title: string; roleId: string; description: string; entityId: string | null; locationId: string | null; departmentId: string | null;
  employmentType: EmploymentType | null; places: number; lastDay: Day | null; facts?: JobFacts; // without them, they stay as they were
};
/** What whoever looks for work sees at a glance, each or none of it (apply-page FR-14). */
export type JobFacts = { takes: string | null; yearsFrom: number | null; yearsTo: number | null; workMode: string | null; skills: string[]; education: string | null; payShown: string | null };
function checkFacts(x: JobFacts): JobFacts {
  const no = (why: string): never => { throw new Refused(why); };
  const years = [x.yearsFrom, x.yearsTo].filter((n) => n !== null), short = (s: string | null, what: string) => ((t) => (t.length > 120 ? no(`Keep ${what} to 120 characters.`) : t || null))((s ?? "").trim().replace(/\s+/g, " "));
  if (x.takes && !Object.hasOwn(KIND_LABEL, x.takes)) no("Choose who the job is for from the list.");
  if (x.workMode && !Object.hasOwn(WORK_MODES, x.workMode)) no("Choose a work mode from the list.");
  if (years.some((n) => !Number.isInteger(n) || n < 0 || n > 60)) no("Enter the years of experience as whole numbers from 0 to 60.");
  if (x.yearsFrom !== null && x.yearsTo !== null && x.yearsFrom > x.yearsTo) no("The years of experience end before they start.");
  if (x.takes === "FRESHER" && years.some((n) => n > 0)) no("A job for freshers asks for no years of experience.");
  const all = x.skills.map((s) => s.trim().replace(/\s+/g, " ")).filter(Boolean), skills = all.filter((s, i) => all.findIndex((o) => o.toLowerCase() === s.toLowerCase()) === i);
  if (skills.length > 20 || skills.some((s) => s.length > 60)) no("Give up to 20 key skills, each up to 60 characters.");
  return { takes: x.takes, yearsFrom: x.yearsFrom, yearsTo: x.yearsTo, workMode: x.workMode, skills, education: short(x.education, "the education"), payShown: short(x.payShown, "the pay") };
}

const NEXT: Record<OpeningState, OpeningState[]> = { DRAFT: ["OPEN"], OPEN: ["PAUSED", "CLOSED"], PAUSED: ["OPEN", "CLOSED"], CLOSED: ["OPEN"] };
const PLACES = [["entityId", "LEGAL_ENTITY"], ["locationId", "LOCATION"], ["departmentId", "DEPARTMENT"]] as const satisfies [keyof OpeningInput, Kind][];
const UNREADY = "A job needs a description and a location before people can see it.";

/** What `filled` is worked out from, for any query of an opening. */
export const COUNTS = { select: { offers: { where: { state: "JOINED" } }, rounds: { where: { moves: "PLAN" } } } } as const;
export const OF_MANDATE = { select: { id: true, _count: { select: { visits: { where: { offer: { replaced: null } } } } } } } as const;
type Counted = { places: number; mandate: { id: string; _count: { visits: number } } | null; drive: { _count: { offers: number; rounds: number } } };
/** A place is filled once someone has joined; in a mandate by a first visit, until the place is opened again (field-hiring BR-1). ROOM in plan/inround.ts says the same. */
export const placesFilled = (o: Counted) => (o.mandate ? o.mandate._count.visits : o.drive._count.offers);
export const allFilled = (o: Counted) => placesFilled(o) >= o.places;
export const onPlan = (o: Counted) => o.drive._count.rounds > 0;
/** On the plan with every place filled: it takes nobody new, sets no interviews and starts no offers (hiring-plan FR-A6). */
export const filled = (o: Counted) => onPlan(o) && allFilled(o);
const FILLED = "Every place in this job is filled. If you need one more person, add a place under Details first.";
export const refuseFilled = (o: Counted) => { if (filled(o)) throw new Refused(FILLED); };
/** Its people come in on the mandate's page only, where the phone is checked and the details are asked for. */
export const refuseMandate = (o: Counted) => { if (o.mandate) throw new Refused("This job belongs to a mandate. Add people on the mandate's own page."); };
/** Whether a drive's job is filled; a drive may belong to no job. */
export async function whyFilled(driveId: string): Promise<string | null> {
  const o = await prisma.opening.findUnique({ where: { driveId }, select: { places: true, mandate: OF_MANDATE, drive: { select: { _count: COUNTS } } } });
  return o && filled(o) ? FILLED : null;
}

/** Past its last day an open job takes nobody. Worked out from the company's date, never stored. Nobody applies to a mandate: recruiters bring its people. */
export const takesApplications = (o: Counted & { state: string; lastDay: Date | null }, today: Day) => o.state === "OPEN" && !o.mandate &&(!o.lastDay || toDay(o.lastDay) >= today) && !filled(o);

/** How much of the database's disk is used, from 0 to 1. Resumes share it with the tests, so applications stop before it is full. */
export async function diskUsed(): Promise<number> {
  const [{ bytes }] = await prisma.$queryRaw<{ bytes: bigint }[]>`SELECT pg_database_size(current_database()) AS bytes`;
  return Number(bytes) / ((Number(process.env.DATABASE_DISK_GB) || 5) * 1024 ** 3);
}
export const FULL = 0.85;
/** Profiles for no job stop earlier, so that whoever floods us with them can't shut out the people who apply. */
export const FULL_OF_PROFILES = 0.6;
export const databaseFull = async (at = FULL) => (await diskUsed()) >= at;

const log = (tx: Tx, actor: Actor, action: string, id: string, meta: Prisma.InputJsonObject = {}) =>
  tx.auditLog.create({ data: { actorId: actor.id, action: `opening.${action}`, entity: "opening", entityId: id, meta } });

/** Holds the opening until the write is saved. */
export async function holdOpening(tx: Tx, id: string) {
  if (!isId(id) || !(await tx.$queryRaw<unknown[]>`SELECT 1 FROM "Opening" WHERE "id" = ${id} FOR UPDATE`).length) throw new Refused("Opening not found. Reload the page.");
  return tx.opening.findUniqueOrThrow({ where: { id }, include: { mandate: OF_MANDATE, drive: { select: { title: true, roleId: true, _count: COUNTS } } } });
}

export async function saveOpening(actor: Actor, id: string | null, x: OpeningInput): Promise<string> {
  const [title, description] = [x.title.trim().replace(/\s+/g, " "), x.description.trim()];
  if (title.length < 2 || title.length > 120) throw new Refused("Enter a title of 2 to 120 characters.");
  if (description.length > 10_000) throw new Refused("Keep the description to 10,000 characters.");
  if (x.employmentType && !Object.hasOwn(TYPE_LABEL, x.employmentType)) throw new Refused("Choose an employment type from the list.");
  if (!Number.isInteger(x.places) || x.places < 1 || x.places > 1000) throw new Refused("Enter how many places there are, from 1 to 1,000.");
  if (x.lastDay && !isDay(x.lastDay)) throw new Refused("Enter the last day to apply as a real date.");
  const facts = x.facts && checkFacts(x.facts);
  return prisma.$transaction(async (tx) => {
    const was = id === null ? null : await holdOpening(tx, id);
    // What it already has may stay, though retired or past since.
    if (x.roleId !== was?.drive.roleId && !(isId(x.roleId) && (await tx.jobRole.count({ where: { id: x.roleId, active: true } })))) throw new Refused("Choose a job role from the list.");
    for (const [key, kind] of PLACES) {
      const to = x[key];
      if (to && to !== was?.[key] && !(await tx.orgItem.count({ where: { id: to, kind, retiredOn: null } }))) throw new Refused(`Choose a ${FIELD_LABEL[kind].toLowerCase()} from the list.`);
    }
    if (x.lastDay && x.lastDay < actor.today && !(was?.lastDay && toDay(was.lastDay) === x.lastDay)) throw new Refused("The last day to apply can't be in the past.");
    if (was && was.state !== "DRAFT" && !(description && x.locationId)) throw new Refused(UNREADY);
    const data = {
      description, entityId: x.entityId, locationId: x.locationId, departmentId: x.departmentId, employmentType: x.employmentType, places: x.places,
      lastDay: x.lastDay && new Date(x.lastDay), activeAt: new Date(), ...facts,
    };
    if (was) {
      await tx.drive.update({ where: { id: was.driveId }, data: { title, roleId: x.roleId } });
      await tx.opening.update({ where: { id: was.id }, data });
      await log(tx, actor, "update", was.id);
      return was.id;
    }
    const drive = await tx.drive.create({ data: { title, roleId: x.roleId, createdById: actor.id }, select: { id: true } });
    const made = await tx.opening.create({ data: { ...data, driveId: drive.id, createdById: actor.id }, select: { id: true } });
    await copyPlan(tx, [drive.id], x.roleId);
    await log(tx, actor, "create", made.id);
    return made.id;
  });
}

export async function setOpeningState(actor: Actor, id: string, to: OpeningState): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const o = await holdOpening(tx, id);
    const from = o.state as OpeningState;
    if (from === to) throw new Refused(`This job is already ${from === "DRAFT" ? "a draft" : OPENING_LABEL[to].toLowerCase()}.`);
    if (!NEXT[from].includes(to)) throw new Refused(`This job is ${from === "DRAFT" ? "a draft" : OPENING_LABEL[from].toLowerCase()}, so that can't be done. Reload the page.`);
    if (to === "OPEN") {
      if (!o.description || !o.locationId) throw new Refused(UNREADY);
      if (o.lastDay && toDay(o.lastDay) < actor.today) throw new Refused("Its last day to apply has passed. Change that day first, or clear it.");
      if (!o.mandate && unnamed(await tx.company.findUniqueOrThrow({ where: { id: companyId() }, select: { name: true, slug: true } }))) throw new Refused("People will see your company on this page. A Company Admin sets its name and web address in Settings first.");
    }
    if (to === "CLOSED" && onPlan(o)) {
      const left = (await undecided(id, tx)).length;
      if (left) throw new Refused(`${left} ${left === 1 ? "person has" : "people have"} no answer yet. Turn them down or keep them for another job, then close it.`);
    }
    const now = new Date();
    if (to === "CLOSED") await closeOpening(tx, id, actor.today);
    else {
      await tx.opening.update({ where: { id }, data: { state: to, activeAt: now, ...(to === "OPEN" && !o.openedAt && { openedAt: now }) } });
      await mandateClock(tx, id, actor.today, to === "OPEN");
    }
    await log(tx, actor, "state", id, { from, to });
  });
}

/** A mandate's days stand still while its job isn't open. The last hold is the only one that can lack an end. */
const mandateClock = (tx: Tx, openingId: string, today: Day, runs: boolean) => (runs
  ? tx.$executeRaw`UPDATE "Mandate" SET "holds" = jsonb_set("holds", ARRAY[(jsonb_array_length("holds") - 1)::text, 'to'], to_jsonb(${today}::text)), "cancelWhy" = NULL WHERE "openingId" = ${openingId} AND "holds" @> '[{"to": null}]'`
  : tx.$executeRaw`UPDATE "Mandate" SET "holds" = "holds" || jsonb_build_array(jsonb_build_object('from', ${today}::text, 'to', NULL)) WHERE "openingId" = ${openingId} AND NOT "holds" @> '[{"to": null}]'`);

/** A mandate closed with every place filled, one of which is free again. Inside a write that holds it. */
export async function openAgain(tx: Tx, id: string, today: Day) {
  await tx.opening.update({ where: { id }, data: { state: "OPEN", activeAt: new Date() }, select: { id: true } });
  await mandateClock(tx, id, today, true);
}

/** Fixes the date people were promised. Opening the job again doesn't move it for those who applied before. */
export async function closeOpening(tx: Tx, id: string, today: Day) {
  const now = new Date();
  await tx.opening.update({ where: { id }, data: { state: "CLOSED", activeAt: now, closedAt: now }, select: { id: true } });
  await mandateClock(tx, id, today, false);
  await tx.$executeRaw`UPDATE "Application" SET "deleteOn" = (${today}::date + interval '12 months')::date WHERE "openingId" = ${id} AND "deleteOn" IS NULL`;
}

const PLACE = { select: { id: true, name: true, retiredOn: true } } as const;
const WITH = {
  mandate: OF_MANDATE,
  drive: { select: { title: true, roleId: true, status: true, role: { select: { name: true } }, _count: COUNTS } }, entity: PLACE, location: PLACE, department: PLACE, _count: { select: { applications: { where: { sameAsId: null } } } },
} as const;

/** What an offer to someone selected in this drive starts with; null for a campus drive. */
export async function offerFrom(driveId: string) {
  const o = await prisma.opening.findUnique({ where: { driveId }, include: { drive: { select: { title: true } } } });
  return o && { title: o.drive.title, LEGAL_ENTITY: o.entityId ?? "", LOCATION: o.locationId ?? "", DEPARTMENT: o.departmentId ?? "", EMPLOYMENT_TYPE: o.employmentType ?? "PERMANENT" };
}

/** One opening, and which of its places have been retired since. */
export async function openingFor(id: string) {
  const o = isId(id) ? await prisma.opening.findUnique({ where: { id }, include: WITH }) : null;
  return o && { ...o, retired: [o.entity, o.location, o.department].filter((p) => p?.retiredOn).map((p) => p!.name) };
}

/** `within`: the ones the reader reaches (reach.ts). */
export async function listOpenings(x: { q: string; state: OpeningState | "all"; page: number; within?: Prisma.OpeningWhereInput }) {
  const has = { contains: x.q.trim().replace(/[\\%_]/g, "\\$&"), mode: "insensitive" } as const;
  const where: Prisma.OpeningWhereInput = { mandate: null, AND: x.within, ...(has.contains && { OR: [{ drive: { title: has } }, { location: { name: has } }] }) }; // mandates have a list of their own
  const mine = { ...where, ...(x.state !== "all" && { state: x.state }) };
  const [rows, total, counts] = await Promise.all([
    prisma.opening.findMany({ where: mine, include: WITH, orderBy: [{ createdAt: "desc" }, { id: "asc" }], take: PAGE, skip: (x.page - 1) * PAGE }),
    prisma.opening.count({ where: mine }),
    prisma.opening.groupBy({ by: ["state"], where, _count: true }),
  ]);
  return { rows, total, counts: Object.fromEntries(counts.map((c) => [c.state, c._count])) as Partial<Record<OpeningState, number>> };
}
