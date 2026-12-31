/** A job role's hiring plan, and its copy on an opening or a campus drive (hiring-plan DESIGN section 3). Changing the plan changes no copy. */
import { isId } from "../access";
import { CALENDAR_ROLES } from "../calendar-server";
import { prisma } from "../db";
import { unready } from "../drives";
import { rangeOf } from "../engine/subjects";
import { LENGTHS, parseCriteria } from "../interviews";
import { Refused, type Actor, type Tx } from "../people/changes";
import type { RoundPlan, RoundSettings } from "./rules";

const MOST = 10;
const TEST = { title: true, kind: true, subjectMix: true, published: true, archived: true, _count: { select: { assignments: true } } } as const;
type Test = { title: string; kind: string; subjectMix: unknown };
const forColleges = (title: string) => new Refused(`“${title}” is given to colleges, so it can't be a later round: their students could open it at once. Take the colleges off the test, or choose another.`);

/** The settings that fit this kind of round, or why not. `may`: who can interview. */
function settings(kind: RoundPlan["kind"], test: Test | null, x: RoundSettings, may: Set<string>): RoundSettings {
  if (x.days !== null && !(Number.isInteger(x.days) && x.days >= 1 && x.days <= 60)) throw new Refused("Enter the days a round may take, from 1 to 60.");
  const moves = x.moves === "PLAN" ? "PLAN" : null;
  if (kind === "TEST") {
    if (moves && x.mark === null) throw new Refused("Enter the pass mark, or let HR decide.");
    const range = test && rangeOf(test);
    if (x.mark !== null && range && !(Number.isInteger(x.mark) && x.mark >= range.min && x.mark <= range.max)) throw new Refused(`The pass mark for “${test.title}” is a whole number from ${range.min} to ${range.max}.`);
    return { moves, mark: x.mark, days: x.days, minutes: null, interviewerIds: [], proof: false };
  }
  if (x.minutes !== null && !(LENGTHS as readonly number[]).includes(x.minutes)) throw new Refused("Pick a length of 30, 45, 60 or 90 minutes.");
  if (!x.interviewerIds.every((id) => may.has(id))) throw new Refused("Choose the interviewers from the list. Someone on it may have left.");
  return { moves, mark: null, days: x.days, minutes: x.minutes, interviewerIds: [...new Set(x.interviewerIds)], proof: x.proof };
}
const mayInterview = async (tx: Tx, ids: string[]) =>
  new Set((await tx.user.findMany({ where: { id: { in: ids }, active: true, role: { in: [...CALENDAR_ROLES] } }, select: { id: true } })).map((u) => u.id));
const stored = (x: RoundSettings) => ({ ...x, proof: x.proof || null });

export const planOf = (roleId: string) => prisma.planRound.findMany({ where: { roleId }, orderBy: { order: "asc" }, include: { assessment: { select: { title: true, published: true, archived: true } } } });

/** Replaces the whole plan. */
export async function savePlan(actor: Actor, roleId: string, rounds: RoundPlan[]): Promise<void> {
  if (rounds.length > MOST) throw new Refused(`Keep a plan to ${MOST} rounds.`);
  await prisma.$transaction(async (tx) => {
    if (!isId(roleId) || !(await tx.$queryRaw<unknown[]>`SELECT 1 FROM "JobRole" WHERE "id" = ${roleId} FOR UPDATE`).length) throw new Refused("Role not found. Reload the page.");
    const tests = new Map((await tx.assessment.findMany({ where: { id: { in: rounds.flatMap((r) => (r.kind === "TEST" && r.assessmentId) || []) }, archived: false }, select: { id: true, ...TEST } })).map((t) => [t.id, t]));
    const may = await mayInterview(tx, rounds.flatMap((r) => r.interviewerIds));
    const used = new Set<string>();
    const data = rounds.map((r, i) => {
      const test = r.kind === "TEST" ? tests.get(r.assessmentId ?? "") ?? null : null;
      if (r.kind === "TEST") {
        if (!test) throw new Refused("Choose a test for each test round.");
        if (used.has(r.assessmentId!)) throw new Refused(`“${test.title}” can be in the plan only once.`);
        used.add(r.assessmentId!);
        if (i && test._count.assignments) throw forColleges(test.title);
      }
      const title = r.title.trim().replace(/\s+/g, " ") || test?.title || "Interview";
      if (title.length > 120) throw new Refused("Keep each round's title to 120 characters.");
      const criteria = r.kind === "TEST" ? [] : parseCriteria(r.criteria);
      if ("error" in criteria) throw new Refused(`${title}: ${criteria.error}`);
      return { roleId, order: i + 1, title, kind: r.kind, assessmentId: test && r.assessmentId, criteria, ...stored(settings(r.kind, test, r, may)) };
    });
    await tx.planRound.deleteMany({ where: { roleId } });
    await tx.planRound.createMany({ data });
    await tx.auditLog.create({ data: { actorId: actor.id, action: "jobrole.plan", entity: "jobrole", entityId: roleId, meta: { rounds: data.length, byThemselves: data.filter((r) => r.moves).length } } });
  });
}

/** Copies the role's plan to drives that have no rounds. How many rounds it has. */
export async function copyPlan(tx: Tx, driveIds: string[], roleId: string): Promise<number> {
  const plan = await tx.planRound.findMany({ where: { roleId }, orderBy: { order: "asc" }, include: { assessment: { select: TEST } } });
  const given = plan.find((r) => r.order > 1 && r.assessment?._count.assignments); // to a college, since the plan was saved
  if (given) throw forColleges(given.assessment!.title);
  await tx.driveRound.createMany({ data: driveIds.flatMap((driveId) => plan.map(({ order, title, kind, assessmentId, criteria, mark, minutes, interviewerIds, proof, days, moves }) => ({ driveId, order, title, kind, assessmentId, criteria, mark, minutes, interviewerIds, proof, days, moves }))) });
  return plan.length;
}

/** Holds a drive, and the opening it runs first, so nobody is moved in meanwhile. */
async function holdDrive(tx: Tx, driveId: string) {
  await tx.$queryRaw`SELECT 1 FROM "Opening" WHERE "driveId" = ${driveId} FOR UPDATE`;
  if (!isId(driveId) || !(await tx.$queryRaw<unknown[]>`SELECT 1 FROM "Drive" WHERE "id" = ${driveId} FOR UPDATE`).length) throw new Refused("Drive not found. Reload the page.");
  return tx.drive.findUniqueOrThrow({ where: { id: driveId }, select: { id: true, roleId: true, status: true, opening: { select: { id: true } }, rounds: { select: { id: true } } } });
}

export async function copyPlanOn(actor: Actor, driveId: string): Promise<number> {
  return prisma.$transaction(async (tx) => {
    const d = await holdDrive(tx, driveId);
    if (d.rounds.length) throw new Refused("This already has rounds. Remove them first to use the role's plan.");
    const n = await copyPlan(tx, [d.id], d.roleId);
    if (!n) throw new Refused("This role has no hiring plan yet. Add one under Job roles.");
    const bad = d.status === "RUNNING" && unready(await tx.driveRound.findMany({ where: { driveId }, orderBy: { order: "asc" }, include: { assessment: { select: { published: true, archived: true } } } }));
    if (bad) throw new Refused(`This drive is running, and the test of round ${bad.order} (${bad.title}) isn't published. Publish it first.`);
    await tx.auditLog.create({ data: { actorId: actor.id, action: "drive.plan", entity: "drive", entityId: d.id, meta: { roleId: d.roleId, rounds: n } } });
    return n;
  });
}

/** Someone is in its rounds: moved in for a job; in a campus drive, everyone with the role as soon as it runs. */
export const someoneIn = async (tx: Tx, d: { id: string; status: string; opening: { id: string } | null }) =>
  (d.opening ? (await tx.application.count({ where: { openingId: d.opening.id, movedAt: { not: null } } })) > 0 : d.status !== "DRAFT") || (await tx.roundDecision.count({ where: { round: { driveId: d.id } } })) > 0;

/** One round of a job or drive. Once someone is in, nobody's rules change; interviewers leave, so who may interview still can, and the days. */
export async function setRound(actor: Actor, roundId: string, x: RoundSettings): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const found = isId(roundId) ? await tx.driveRound.findUnique({ where: { id: roundId }, select: { driveId: true } }) : null;
    if (!found) throw new Refused("Round not found. Reload the page.");
    const d = await holdDrive(tx, found.driveId);
    const r = await tx.driveRound.findUnique({ where: { id: roundId }, include: { assessment: { select: TEST } } });
    if (!r) throw new Refused("Round not found. Reload the page.");
    const to = settings(r.kind, r.assessment, x, await mayInterview(tx, x.interviewerIds));
    if ((to.mark !== r.mark || to.moves !== r.moves || to.minutes !== r.minutes || to.proof !== !!r.proof) && (await someoneIn(tx, d))) throw new Refused("People are already in these rounds, so only who may interview and the days allowed can change.");
    await tx.driveRound.update({ where: { id: r.id }, data: stored(to) });
    await tx.auditLog.create({ data: { actorId: actor.id, action: "round.settings", entity: "drive", entityId: d.id, meta: { roundId, ...to } } });
  });
}
