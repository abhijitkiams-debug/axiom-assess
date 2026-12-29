/**
 * Corrections to a day (time-and-exit FR-C9, FR-C11, FR-C12). People ask, their manager or HR answers, and HR settles days itself. The first
 * marks stay as they were. Nobody answers or settles their own (BR-1). Outside someone's access a correction is "not found".
 */
import type { Prisma } from "@prisma/client";
import { isId } from "../access";
import { prisma } from "../db";
import { leaveYears, policyOn, ruleOn, yearOf } from "../leave/balance";
import { leaveOf, leaveWrite, why, writeEntries } from "../leave/entries";
import { answerers, mayAnswer } from "../leave/requests";
import { companyZone, findPeople, inScope, mayManage, type Viewer } from "../people/access";
import { Refused, type Tx } from "../people/changes";
import { addDays, isDay, showDay, toDay, todayIn, type Day } from "../people/fields";
import type { Db } from "../time/timeline";
import { saysTimes, wallClock } from "./day";
import { daysOf, type DayRow } from "./days";
import { comparedFrom } from "./sheet";

const ASK_BACK = 62; // days: the month before last is with payroll by then
const SETTLE_MOST = 500;
const gone = () => new Refused("That request was not found. Reload the page.");
const log = (tx: Tx, actorId: string, action: string, entityId: string, meta: Prisma.InputJsonObject) => tx.auditLog.create({ data: { actorId, action: `attendance.${action}`, entity: "attendance-fix", entityId, meta } });

/** Minutes after midnight; an Out past 1440 is on the next day. */
export type Times = { inAt: number; outAt: number };
function checkTimes({ inAt, outAt }: Times) {
  if (![inAt, outAt].every(Number.isInteger) || inAt < 0 || inAt > 1439 || outAt <= inAt || outAt > inAt + 1440) throw new Refused("Enter both times.");
}
const ends = (day: Day, t: Times) => Date.parse(day) / 60_000 + t.outAt;

/* ------------------------------ Asking ------------------------------ */

/** One's own day, if it can be asked about. */
async function own(db: Db, v: Viewer, day: Day, now: Date): Promise<DayRow> {
  if (!isDay(day)) throw new Refused("Enter the day as a real date.");
  if (day > v.today) throw new Refused("That day is in the future.");
  if (day < addDays(v.today, -ASK_BACK)) throw new Refused("That is too long ago. Ask HR.");
  const [d] = (await daysOf(db, [v.employeeId!], day, day, v.today, now)).get(v.employeeId!)!.days;
  if (!d?.rule) throw new Refused("You don’t mark attendance on that day.");
  if (d.asked) throw new Refused("A request for that day already waits for an answer. Cancel it first to ask again.");
  return d;
}
type Wish = { kind: "TIMES"; inAt: number; outAt: number } | { kind: "LIEU"; amount: number; typeId: string };
async function asking(v: Viewer, day: Day, reason: string, now: Date, wish: Wish, check: (tx: Tx, d: DayRow) => Promise<void> | void): Promise<string> {
  if (!v.employeeId) throw new Refused("Employee not found.");
  const id = v.employeeId, said = why(reason, "Say what happened. Whoever answers reads it.");
  return leaveWrite([id], async (tx) => {
    await check(tx, await own(tx, v, day, now));
    const f = await tx.dayFix.create({ data: { ...wish, employeeId: id, day: new Date(day), reason: said, createdById: v.userId }, select: { id: true } });
    await log(tx, v.userId, "ask", f.id, { employeeId: id, day, ...wish });
    return f.id;
  });
}

export async function askTimes(v: Viewer, { day, inAt, outAt }: { day: Day } & Times, reason: string, now = new Date()): Promise<string> {
  checkTimes({ inAt, outAt });
  const nowAt = wallClock(await companyZone())(now);
  return asking(v, day, reason, now, { kind: "TIMES", inAt, outAt }, () => {
    if (ends(day, { inAt, outAt }) > nowAt) throw new Refused("The time you left is still in the future.");
  });
}

/** The kinds of leave that give a day back for working on a day off, by the viewer's own policy. */
export async function lieuOffered(v: Viewer): Promise<{ id: string; name: string }[]> {
  if (!v.employeeId) return [];
  const [l, types] = await Promise.all([leaveOf(prisma, [v.employeeId], v.today), prisma.leaveType.findMany({ orderBy: [{ position: "asc" }, { name: "asc" }], select: { id: true, name: true } })]);
  const policy = policyOn(l.get(v.employeeId)!.person, v.today);
  return types.filter((t) => ruleOn(policy, t.id, v.today)?.forWorking);
}
export async function askLieu(v: Viewer, { day, amount, typeId }: { day: Day; amount: number; typeId: string }, reason: string, now = new Date()): Promise<string> {
  if (!(await lieuOffered(v)).some((t) => t.id === typeId)) throw new Refused("Your leave policy doesn’t give days back for working on a day off.");
  if (amount !== 50 && amount !== 100) throw new Refused("Ask for a whole day or half a day.");
  return asking(v, day, reason, now, { kind: "LIEU", amount, typeId }, async (tx, d) => {
    if (d.kind.work) throw new Refused("That was a working day.");
    if (d.overtime) throw new Refused("That day already counts as overtime, so it can’t give a day back too.");
    if (!d.marks.length && !d.corrected) throw new Refused("There are no marks on that day. Ask to correct its times first.");
    if (await tx.dayFix.count({ where: { employeeId: v.employeeId!, day: new Date(day), kind: "LIEU", state: "APPROVED" } })) throw new Refused("You already have a day back for that day.");
  });
}

export async function cancelFix(v: Viewer, id: string): Promise<void> {
  const f = isId(id) && v.employeeId ? await prisma.dayFix.findFirst({ where: { id, employeeId: v.employeeId }, select: { id: true } }) : null;
  if (!f) throw gone();
  await leaveWrite([v.employeeId!], async (tx) => {
    if (!(await tx.dayFix.updateMany({ where: { id, state: "WAITING" }, data: { state: "CANCELLED" } })).count) throw new Refused("This was already answered.");
    await log(tx, v.userId, "cancel", id, { employeeId: v.employeeId });
  });
}

/* ------------------------------ Answering ------------------------------ */

const DONE: Record<string, string> = { APPROVED: "approved", DECLINED: "turned down", CANCELLED: "cancelled" };

/** A day back, as leave from today on, that lapses when the policy says. */
async function giveDay(tx: Tx, v: Viewer, employeeId: string, day: Day, typeId: string, amount: number) {
  const l = (await leaveOf(tx, [employeeId], v.today)).get(employeeId)!, rule = ruleOn(policyOn(l.person, v.today), typeId, v.today), year = yearOf(leaveYears(l.person, v.today), v.today);
  if (!rule?.forWorking || !year) throw new Refused("Their leave policy no longer gives days back for working on a day off.");
  await writeEntries(tx, employeeId, [{ typeId, year: year.from, amount, kind: "GIVEN", on: v.today, lapsesOn: rule.lapseDays ? addDays(v.today, rule.lapseDays) : null, key: `lieu:${day}` }], { note: `For working on ${showDay(day)}`, createdById: v.userId });
}

/** Each on its own: one that can't be answered doesn't stop the rest. */
export async function answerFixes(v: Viewer, ids: string[], yes: boolean, reason = ""): Promise<{ done: number; refused: { id: string; why: string }[] }> {
  const answer = yes ? null : why(reason, "Say why you turn it down. They read this.");
  const refused: { id: string; why: string }[] = [];
  for (const id of new Set(ids)) {
    try {
      const f = isId(id) ? await prisma.dayFix.findUnique({ where: { id }, select: { employeeId: true } }) : null;
      if (!f || !(await mayAnswer(v, f.employeeId))) throw gone();
      await leaveWrite([f.employeeId], async (tx) => {
        const now = await tx.dayFix.findUniqueOrThrow({ where: { id } });
        if (now.state !== "WAITING") throw new Refused(`This was already ${DONE[now.state]}.`);
        await tx.dayFix.update({ where: { id }, data: { state: yes ? "APPROVED" : "DECLINED", answeredById: v.userId, answeredAt: new Date(), answer }, select: { id: true } });
        if (yes && now.kind === "LIEU") await giveDay(tx, v, now.employeeId, toDay(now.day), now.typeId!, now.amount!);
        await log(tx, v.userId, yes ? "approve" : "decline", id, { employeeId: now.employeeId, day: toDay(now.day), ...(answer && { why: answer }) });
      });
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
      refused.push({ id, why: e.message });
    }
  }
  return { done: new Set(ids).size - refused.length, refused };
}

export type Waiting = { id: string; employeeId: string; name: string; number: string; day: Day; kind: "TIMES" | "LIEU"; wants: string; was: string; reason: string; askedOn: Day };
/** Corrections that wait for the viewer's answer, by the same rule as leave. `all`: everything HR may answer, whoever it waits for. */
export async function fixesFor(v: Viewer, all = false, now = new Date()): Promise<Waiting[]> {
  if (!v.scope && !v.reports.length) return [];
  const rows = await prisma.dayFix.findMany({ where: { state: "WAITING", employeeId: { notIn: v.selves } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], include: { type: { select: { name: true } } } });
  if (!rows.length) return [];
  const { at, zone, waits } = await answerers(v);
  const mine = rows.filter((r) => (all ? inScope(v.scope, at.get(r.employeeId)!) : waits(r.employeeId, r.createdAt)));
  if (!mine.length) return [];
  const span = mine.map((r) => toDay(r.day)).sort();
  const days = await daysOf(prisma, [...new Set(mine.map((r) => r.employeeId))], span[0], span.at(-1)!, v.today, now);
  return mine.map((r) => {
    const p = at.get(r.employeeId)!, day = toDay(r.day);
    return {
      id: r.id, employeeId: p.id, name: p.name, number: p.number, day, kind: r.kind as Waiting["kind"], reason: r.reason, askedOn: todayIn(zone, r.createdAt),
      wants: r.kind === "LIEU" ? `${r.amount === 100 ? "A day" : "Half a day"} back as ${r.type!.name}` : saysTimes({ inAt: r.inAt!, outAt: r.outAt! }),
      was: days.get(p.id)!.days.find((d) => d.day === day)?.why ?? "",
    };
  });
}

/* ------------------------------ By HR ------------------------------ */

/** HR says how these days count, or when someone was here. How many days were settled. */
export async function settleDays(v: Viewer, rows: { employeeId: string; day: Day }[], as: { amount: number } | Times, reason: string, now = new Date()): Promise<number> {
  const said = why(reason);
  if ("amount" in as) { if (![0, 50, 100].includes(as.amount)) throw new Refused("Choose how the day counts from the list."); } else checkTimes(as);
  const wanted = [...new Map(rows.map((r) => [`${r.employeeId} ${r.day}`, r])).values()];
  if (!wanted.length) throw new Refused("Choose at least one day.");
  if (wanted.length > SETTLE_MOST) throw new Refused(`Settle at most ${SETTLE_MOST} days at once.`);
  if (wanted.some((r) => !isDay(r.day) || r.day > v.today)) throw new Refused("Choose days that have come.");
  const ids = [...new Set(wanted.map((r) => r.employeeId))];
  if (ids.some((id) => v.selves.includes(id))) throw new Refused("You can’t settle your own days. Ask another HR user.");
  const people = v.scope ? (await findPeople(v, ids, "full")).filter((p) => mayManage(v, p)) : [];
  if (people.length !== ids.length) throw new Refused("Employee not found.");
  const nowAt = wallClock(await companyZone())(now);
  if ("outAt" in as && wanted.some((r) => ends(r.day, as) > nowAt)) throw new Refused("The time they left is still in the future.");
  await leaveWrite(ids, async (tx) => {
    const span = wanted.map((r) => r.day).sort(), days = await daysOf(tx, ids, span[0], span.at(-1)!, v.today, now);
    const dayOf = (r: { employeeId: string; day: Day }) => days.get(r.employeeId)!.days.find((d) => d.day === r.day);
    if (!wanted.every(dayOf)) throw new Refused("Someone didn’t work here on one of these days. Reload the page.");
    const from = new Map<string, Day | null>();
    for (const e of new Set(wanted.map((r) => dayOf(r)!.entityId))) if (e) from.set(e, await comparedFrom(tx, e));
    if (wanted.some((r) => r.day < (from.get(dayOf(r)!.entityId ?? "") ?? ""))) throw new Refused("One of these days is too long ago: payroll is done with that month, and no sheet would show the change.");
    const what = "amount" in as ? { kind: "COUNT", amount: as.amount } : { kind: "TIMES", inAt: as.inAt, outAt: as.outAt };
    // What the person asked about that day is answered by this; approved later, it would undo it.
    await tx.dayFix.updateMany({ where: { kind: "TIMES", state: "WAITING", OR: wanted.map((r) => ({ employeeId: r.employeeId, day: new Date(r.day) })) }, data: { state: "DECLINED", answeredById: v.userId, answeredAt: new Date(), answer: `HR settled this day: ${said}` } });
    await tx.dayFix.createMany({ data: wanted.map((r) => ({ ...what, employeeId: r.employeeId, day: new Date(r.day), reason: said, state: "APPROVED", createdById: v.userId, answeredById: v.userId, answeredAt: new Date() })) });
    await tx.auditLog.createMany({ data: wanted.map((r) => ({ actorId: v.userId, action: "attendance.settle", entity: "employee", entityId: r.employeeId, meta: { ...what, day: r.day, why: said } })) });
  });
  return wanted.length;
}
