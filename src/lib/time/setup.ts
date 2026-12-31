/**
 * Work patterns, holidays and leave policies (time-and-exit FR-A1 to FR-A5). They are for the whole company, so the caller checks that whoever
 * changes them sees everyone (BR-2). One person's own pattern is checked here. Who gets what is worked out in timeline.ts.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { policyOn, type Give } from "../leave/balance";
import { findPeople, findPerson, mayManage, type Viewer } from "../people/access";
import { peopleWrite, Refused, type Actor, type Tx } from "../people/changes";
import { addDays, isDay, showDay, toDay, type Day } from "../people/fields";
import type { Rules } from "../people/groups";
import { isUniqueViolation } from "../students";
import { timelines } from "./timeline";

const log = (tx: Tx, actor: Actor, what: string, entityId: string, meta: Prisma.InputJsonObject = {}) =>
  tx.auditLog.create({ data: { actorId: actor.id, action: `leave.${what}`, entity: "leave", entityId, meta } });
export const gone = () => new Refused("That entry was not found. Reload the page.");
export const named = (name: string) => { const s = name.trim(); if (!s || s.length > 80) throw new Refused("Enter a name, in up to 80 characters."); return s; };
export const whole = (n: number | null, from: number, to: number, why: string) => { if (n !== null && (!Number.isInteger(n) || n < from || n > to)) throw new Refused(why); };
/** The database has the last word on what may exist twice. */
export async function once<T>(why: string, work: Promise<T>): Promise<T> {
  try { return await work; } catch (e) { if (isUniqueViolation(e)) throw new Refused(why); throw e; }
}
export async function groupFrom(tx: Tx, id: string | null) {
  if (id !== null && !(await tx.peopleGroup.findUnique({ where: { id }, select: { id: true } }))) throw new Refused("Choose a group from the list.");
  return id;
}

/* ------------------------------ Order ------------------------------ */

export const LISTS = ["policy", "pattern", "type", "attendance"] as const;
/** One place up or down in the list; the first that fits is someone's. */
export const move = (actor: Actor, list: (typeof LISTS)[number], id: string, by: -1 | 1) =>
  peopleWrite(async (tx) => {
    const orderBy = [{ position: "asc" as const }, { id: "asc" as const }];
    const rows = list === "policy" ? await tx.leavePolicy.findMany({ orderBy, select: { id: true } }) : list === "pattern" ? await tx.workPattern.findMany({ where: { forAll: false }, orderBy, select: { id: true } })
      : list === "attendance" ? await tx.attendanceRule.findMany({ orderBy, select: { id: true } }) : await tx.leaveType.findMany({ orderBy, select: { id: true } });
    const ids = rows.map((r) => r.id), at = ids.indexOf(id), to = at + by;
    if (at < 0) throw gone();
    if (to < 0 || to >= ids.length) return;
    if (list === "attendance") {
      // Where both counted on a day that has passed, that day would read differently.
      const two = await tx.attendanceRule.findMany({ where: { id: { in: [ids[at], ids[to]] } }, select: { startsOn: true, endsOn: true } });
      const both = Math.max(...two.map((r) => +r.startsOn));
      if (both < +new Date(actor.today) && two.every((r) => !r.endsOn || +r.endsOn >= both)) throw new Refused("Both rules have started, so their order stays. End one, and add another for the days to come.");
    }
    [ids[at], ids[to]] = [ids[to], ids[at]];
    for (const [position, x] of ids.entries()) {
      const args = { where: { id: x }, data: { position }, select: { id: true } };
      await (list === "policy" ? tx.leavePolicy.update(args) : list === "pattern" ? tx.workPattern.update(args) : list === "attendance" ? tx.attendanceRule.update(args) : tx.leaveType.update(args));
    }
    const what = list === "attendance" ? "attendance" : "leave";
    await tx.auditLog.create({ data: { actorId: actor.id, action: `${what}.order`, entity: what, entityId: id, meta: { list, to } } });
  });
export const LAST = 1_000_000; // a new one goes last; the next move numbers them all

/* ------------------------------ Work patterns ------------------------------ */

export type PatternInput = { name: string; groupId: string | null; forAll: boolean; startsOn: Day; days: number[] };
export const savePattern = (actor: Actor, id: string | null, x: PatternInput): Promise<string> =>
  once("There is already a pattern for everyone.", peopleWrite(async (tx) => {
    const name = named(x.name);
    if (!isDay(x.startsOn) || new Date(x.startsOn).getUTCDay() !== 1) throw new Refused("The first week has to start on a Monday.");
    if (x.days.length % 7 || x.days.length < 7 || x.days.length > 42 || x.days.some((d) => ![0, 1, 2].includes(d))) throw new Refused("A pattern is one to six whole weeks.");
    if (!x.days.some(Boolean)) throw new Refused("Choose at least one working day.");
    const data = { name, groupId: x.forAll ? null : await groupFrom(tx, x.groupId), forAll: x.forAll, startsOn: new Date(x.startsOn), days: x.days };
    if (id && !(await tx.workPattern.updateMany({ where: { id }, data })).count) throw gone();
    const at = id ?? (await tx.workPattern.create({ data: { ...data, position: LAST }, select: { id: true } })).id;
    await log(tx, actor, "pattern", at, { ...x });
    return at;
  }));

export const removePattern = (actor: Actor, id: string) =>
  peopleWrite(async (tx) => {
    const p = await tx.workPattern.findUnique({ where: { id }, select: { name: true, _count: { select: { people: true } } } });
    if (!p) throw gone();
    if (p._count.people) throw new Refused("This can’t be removed: someone has it as their own, now or in the past.");
    await tx.workPattern.delete({ where: { id }, select: { id: true } });
    await log(tx, actor, "pattern.remove", id, { name: p.name });
  });

/** One person's own pattern from a date on; null goes back to their group's. */
export async function givePattern(v: Viewer, employeeId: string, patternId: string | null, startsOn: Day): Promise<void> {
  if (v.selves.includes(employeeId)) throw new Refused("You can’t change your own pattern. Ask another HR user.");
  const p = await findPerson(v, employeeId, "full");
  if (!p || !mayManage(v, p)) throw new Refused("Employee not found.");
  if (!isDay(startsOn)) throw new Refused("Enter the date it starts.");
  await peopleWrite(async (tx) => {
    if (patternId && !(await tx.workPattern.findUnique({ where: { id: patternId }, select: { id: true } }))) throw new Refused("Choose a pattern from the list.");
    const [on, data] = [new Date(startsOn), { patternId, createdById: v.userId }];
    await tx.patternFor.upsert({ where: { employeeId_startsOn: { employeeId, startsOn: on } }, update: data, create: { ...data, employeeId, startsOn: on }, select: { id: true } });
    await tx.auditLog.create({ data: { actorId: v.userId, action: "leave.pattern.give", entity: "employee", entityId: employeeId, meta: { patternId, startsOn } } });
  });
}

/* ------------------------------ Holidays ------------------------------ */

export type HolidayInput = { locationId: string; day: Day; name: string; optional: boolean };
export const saveHoliday = (actor: Actor, id: string | null, x: HolidayInput): Promise<string> =>
  once("There is already a holiday on that day at this location.", peopleWrite(async (tx) => {
    const name = named(x.name);
    if (!isDay(x.day)) throw new Refused("Enter the date as a real date.");
    if (!(await tx.orgItem.findFirst({ where: { id: x.locationId, kind: "LOCATION" }, select: { id: true } }))) throw new Refused("Choose a location from the list.");
    const data = { locationId: x.locationId, day: new Date(x.day), name, optional: x.optional };
    if (id && !(await tx.holiday.updateMany({ where: { id }, data })).count) throw gone();
    const at = id ?? (await tx.holiday.create({ data, select: { id: true } })).id;
    await log(tx, actor, "holiday", at, { ...x });
    return at;
  }));

export const removeHoliday = (actor: Actor, id: string) =>
  peopleWrite(async (tx) => {
    const h = await tx.holiday.findUnique({ where: { id }, select: { name: true, day: true, locationId: true } });
    if (!h) throw gone();
    await tx.holiday.delete({ where: { id }, select: { id: true } });
    await log(tx, actor, "holiday.remove", id, { name: h.name, day: toDay(h.day), locationId: h.locationId });
  });

/** Last year's list on the same dates of another year, for HR to correct; days that have a holiday already stay as they are. How many were added. */
export const copyHolidays = (actor: Actor, locationId: string, from: number, to: number): Promise<number> =>
  peopleWrite(async (tx) => {
    const year = (y: number) => ({ gte: new Date(`${y}-01-01`), lte: new Date(`${y}-12-31`) });
    const rows = (await tx.holiday.findMany({ where: { locationId, day: year(from) } })).map((h) => ({ ...h, on: `${to}${toDay(h.day).slice(4)}` })).filter((h) => isDay(h.on));
    const { count } = await tx.holiday.createMany({ data: rows.map((h) => ({ locationId, name: h.name, optional: h.optional, day: new Date(h.on) })), skipDuplicates: true });
    await log(tx, actor, "holiday.copy", locationId, { from, to, count });
    return count;
  });

/* ------------------------------ Policies, types and rules ------------------------------ */

export const saveType = (actor: Actor, id: string | null, x: { name: string; paid: boolean; private: boolean }): Promise<string> =>
  peopleWrite(async (tx) => {
    const name = named(x.name);
    if (await tx.leaveType.findFirst({ where: { name: { equals: name.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" }, ...(id && { id: { not: id } }) }, select: { id: true } })) throw new Refused("There is already a kind of leave with this name.");
    const data = { name, paid: x.paid, private: x.private };
    if (id && !(await tx.leaveType.updateMany({ where: { id }, data })).count) throw gone();
    const at = id ?? (await tx.leaveType.create({ data: { ...data, position: LAST }, select: { id: true } })).id;
    await log(tx, actor, "type", at, data);
    return at;
  });

export type PolicyInput = { name: string; groupId: string | null; yearMonth: number; optionalHolidays: number };
export const savePolicy = (actor: Actor, id: string | null, x: PolicyInput): Promise<string> =>
  peopleWrite(async (tx) => {
    const data = { name: named(x.name), groupId: await groupFrom(tx, x.groupId), yearMonth: x.yearMonth, optionalHolidays: x.optionalHolidays };
    if (!Number.isInteger(x.yearMonth) || x.yearMonth < 1 || x.yearMonth > 12) throw new Refused("Choose the month its year starts.");
    whole(x.optionalHolidays, 0, 50, "Enter how many optional holidays, up to 50.");
    if (id) {
      const now = await tx.leavePolicy.findUnique({ where: { id }, select: { startsOn: true, yearMonth: true } });
      if (!now) throw gone();
      // Every entry names its leave year, so the year can't move under them.
      if (now.startsOn && now.yearMonth !== x.yearMonth) throw new Refused("The month its year starts can’t change once a policy is switched on. End this one and copy it to a new one.");
      await tx.leavePolicy.update({ where: { id }, data, select: { id: true } });
    }
    const at = id ?? (await tx.leavePolicy.create({ data: { ...data, position: LAST }, select: { id: true } })).id;
    await log(tx, actor, "policy", at, data);
    return at;
  });

async function policyUsed(tx: Tx, id: string, today: Day) {
  const p = await tx.leavePolicy.findUnique({ where: { id }, select: { name: true, startsOn: true, rules: { select: { _count: { select: { requests: true } } } } } });
  if (!p) throw gone();
  return { ...p, used: (p.startsOn !== null && toDay(p.startsOn) <= today) || p.rules.some((r) => r._count.requests) };
}

/** From which day people have it; null takes that back while nobody has used it. */
export const switchPolicy = (actor: Actor, id: string, startsOn: Day | null) =>
  peopleWrite(async (tx) => {
    const p = await policyUsed(tx, id, actor.today);
    if (startsOn !== null && (!isDay(startsOn) || startsOn < addDays(actor.today, -366))) throw new Refused("Enter a real date, at most a year back.");
    if (p.used) throw new Refused("This policy is being used, so its first day stays. You can end it instead.");
    if (startsOn && !p.rules.length) throw new Refused("Add at least one kind of leave first.");
    await tx.leavePolicy.update({ where: { id }, data: { startsOn: startsOn && new Date(startsOn), endsOn: null }, select: { id: true } });
    await log(tx, actor, startsOn ? "policy.on" : "policy.off", id, { startsOn });
  });

/** The last day it counts; null lets it go on. */
export const endPolicy = (actor: Actor, id: string, endsOn: Day | null) =>
  peopleWrite(async (tx) => {
    const p = await policyUsed(tx, id, actor.today);
    if (!p.startsOn) throw new Refused("This policy is not switched on.");
    if (endsOn !== null && (!isDay(endsOn) || endsOn < actor.today || endsOn < toDay(p.startsOn))) throw new Refused("The last day has to be today or later, and not before it starts.");
    await tx.leavePolicy.update({ where: { id }, data: { endsOn: endsOn && new Date(endsOn) }, select: { id: true } });
    await log(tx, actor, "policy.end", id, { endsOn });
  });

export const removePolicy = (actor: Actor, id: string) =>
  peopleWrite(async (tx) => {
    const p = await policyUsed(tx, id, actor.today);
    if (p.used) throw new Refused("This policy is being used, so it can’t be removed. You can end it instead.");
    await tx.leavePolicy.delete({ where: { id }, select: { id: true } });
    await log(tx, actor, "policy.remove", id, { name: p.name });
  });

export type RuleInput = {
  offered: boolean; give: Give; days: number; workedPer: number | null; workedAfter: number | null; canAsk: boolean; halfDays: boolean; mostAtOnce: number | null; noticeDays: number;
  documentAfter: number | null; carry: number | null; rest: "LAPSE" | "ENCASH"; lapseDays: number | null; waitMonths: number; countsOff: boolean;
  forWorking: boolean; // given back for working on a day off or a holiday
};
/** The day a rule counts from while its policy isn't switched on: always. */
export const ALWAYS_ON: Day = "2000-01-01";

/** What a policy says about one kind of leave, from a day on. Days already given stay. */
export const saveRule = (actor: Actor, policyId: string, typeId: string, startsOn: Day | null, x: RuleInput): Promise<void> =>
  peopleWrite(async (tx) => {
    const p = await tx.leavePolicy.findUnique({ where: { id: policyId }, select: { startsOn: true, yearMonth: true } });
    const type = await tx.leaveType.findUnique({ where: { id: typeId }, select: { id: true } });
    if (!p || !type) throw gone();
    if (p.startsOn && !startsOn) throw new Refused("Say from which day the change counts.");
    if (p.startsOn && (!isDay(startsOn) || startsOn < actor.today)) throw new Refused("The change can count from today or later. What was given before stays.");
    if (!["YEARLY", "MONTHLY", "WORKED", "HAND", "NONE"].includes(x.give) || !["LAPSE", "ENCASH"].includes(x.rest)) throw new Refused("Choose from the list.");
    whole(x.days, 0, 36600, "Enter the days a year, up to 366.");
    if (x.give === "WORKED" && (x.workedPer === null || x.workedAfter === null)) throw new Refused("Say how many days worked give a day, and after how many.");
    whole(x.workedPer, 1, 366, "Enter how many days worked give one day, up to 366.");
    whole(x.workedAfter, 0, 366, "Enter after how many days worked, up to 366.");
    whole(x.mostAtOnce, 1, 366, "Enter the most days in one go, up to 366.");
    whole(x.noticeDays, 0, 366, "Enter the days of notice, up to 366.");
    whole(x.documentAfter, 0, 366, "Enter after how many days a document is needed, up to 366.");
    whole(x.carry, 0, 36600, "Enter how many days carry over, up to 366.");
    whole(x.lapseDays, 1, 366, "Enter after how many days they lapse, up to 366.");
    whole(x.waitMonths, 0, 60, "Enter the months, up to 60.");
    if (x.forWorking && x.give === "NONE") throw new Refused("Leave without a balance can’t give a day back for working on a day off.");
    const from = new Date(p.startsOn ? startsOn! : ALWAYS_ON), key = { policyId_typeId_startsOn: { policyId, typeId, startsOn: from } };
    const { offered, give, days, workedPer, workedAfter, canAsk, halfDays, mostAtOnce, noticeDays, documentAfter, carry, rest, lapseDays, waitMonths, countsOff, forWorking } = x;
    const data = { offered, give, days, workedPer, workedAfter, canAsk, halfDays, mostAtOnce, noticeDays, documentAfter, carry, rest, lapseDays, waitMonths, countsOff, forWorking };
    const now = await tx.leaveRule.findUnique({ where: key, select: { _count: { select: { requests: true } } } });
    if (now?._count.requests) throw new Refused("A request already uses the rule from that day. Choose a later day.");
    // Half a year given one way and half another would give twice, or not at all.
    const others = await tx.leaveRule.findMany({ where: { policyId, typeId, offered: true, startsOn: { not: from } }, select: { startsOn: true, give: true } });
    const inOrder = [...others, ...(offered ? [{ startsOn: from, give }] : [])].sort((a, b) => +a.startsOn - +b.startsOn), first = `${String(p.yearMonth).padStart(2, "0")}-01`;
    if (inOrder.some((r, i) => i && r.give !== inOrder[i - 1].give && toDay(r.startsOn).slice(5) !== first)) throw new Refused("How days are given can only change on the first day of a leave year. Choose that day.");
    await tx.leaveRule.upsert({ where: key, update: data, create: { policyId, typeId, startsOn: from, ...data }, select: { id: true } });
    const below = await warnings(policyId, tx);
    await log(tx, actor, "rule", policyId, { typeId, startsOn: p.startsOn ? startsOn : null, ...data, ...(below.length && { below }) });
  });

/** The same policy again, not switched on, for the next entity to change. Its rules as they stand last. */
export const copyPolicy = (actor: Actor, id: string): Promise<string> =>
  peopleWrite(async (tx) => {
    const p = await tx.leavePolicy.findUnique({ where: { id }, include: { rules: { orderBy: { startsOn: "asc" } } } });
    if (!p) throw gone();
    const last = new Map(p.rules.map((r) => [r.typeId, r]));
    const copy = await tx.leavePolicy.create({ data: { name: `${p.name.slice(0, 72)} (copy)`, groupId: p.groupId, yearMonth: p.yearMonth, optionalHolidays: p.optionalHolidays, position: LAST }, select: { id: true } });
    await tx.leaveRule.createMany({ data: [...last.values()].filter((r) => r.offered).map(({ id: _id, companyId: _c, ...r }) => ({ ...r, policyId: copy.id, startsOn: new Date(ALWAYS_ON) })) });
    await log(tx, actor, "policy.copy", copy.id, { from: id });
    return copy.id;
  });

/* ------------------------------ The starting policy ------------------------------ */

const PLAIN: RuleInput = { offered: true, give: "YEARLY", days: 0, workedPer: null, workedAfter: null, canAsk: true, halfDays: true, mostAtOnce: null, noticeDays: 0, documentAfter: null, carry: 0, rest: "LAPSE", lapseDays: null, waitMonths: 0, countsOff: false, forWorking: false };
const BY_HR: Partial<RuleInput> = { give: "HAND", canAsk: false, halfDays: false, countsOff: true };
/** Spec section 9: a suggestion for HR to change, and for a labour lawyer to read, before it is switched on. */
const START: { name: string; paid?: false; private?: true; rule: Partial<RuleInput> }[] = [
  { name: "Earned", rule: { give: "MONTHLY", days: 1800, carry: 4500, rest: "ENCASH" } },
  { name: "Casual", rule: { days: 800, mostAtOnce: 3 } },
  { name: "Sick", rule: { days: 1200, documentAfter: 2 } },
  { name: "Day in lieu", rule: { give: "HAND", lapseDays: 60, forWorking: true } },
  { name: "Bereavement", rule: { days: 500 } },
  { name: "Maternity", private: true, rule: { ...BY_HR, days: 26 * 700 } },
  { name: "Adoption", private: true, rule: { ...BY_HR, days: 12 * 700 } },
  { name: "Miscarriage", private: true, rule: { ...BY_HR, days: 6 * 700 } },
  { name: "New father", rule: { ...BY_HR, days: 1000, countsOff: false } },
  { name: "Unpaid", paid: false, rule: { give: "NONE" } },
];

export const startingPolicy = (actor: Actor): Promise<string> =>
  peopleWrite(async (tx) => {
    const have = new Map((await tx.leaveType.findMany({ select: { id: true, name: true } })).map((t) => [t.name.toLowerCase(), t.id]));
    const { id } = await tx.leavePolicy.create({ data: { name: "Starting policy", optionalHolidays: 2, position: LAST }, select: { id: true } });
    for (const [i, t] of START.entries()) {
      const typeId = have.get(t.name.toLowerCase()) ?? (await tx.leaveType.create({ data: { name: t.name, paid: t.paid ?? true, private: t.private ?? false, position: LAST + i }, select: { id: true } })).id;
      await tx.leaveRule.create({ data: { policyId: id, typeId, startsOn: new Date(ALWAYS_ON), ...PLAIN, ...t.rule }, select: { id: true } });
    }
    await log(tx, actor, "policy.start", id);
    return id;
  });

/**
 * Where a policy gives less than spec section 9 says the law does. Not legal advice.
 * shortcut: maternity, adoption and miscarriage are known by their names; give kinds of leave a kind of their own once a customer names them otherwise.
 */
export async function warnings(policyId: string, db: Tx | typeof prisma = prisma): Promise<string[]> {
  const rules = await db.leaveRule.findMany({ where: { policyId }, orderBy: { startsOn: "asc" }, include: { type: { select: { name: true, paid: true, private: true } } } });
  const now = [...new Map(rules.map((r) => [r.typeId, r])).values()].filter((r) => r.offered && r.type.paid);
  const out: string[] = [];
  // 15 a year is one for every 20 days of a 300-day year, the most anyone works.
  const annual = now.filter((r) => !r.type.private && (r.carry === null || r.carry > 0)).filter((r) => (r.give === "WORKED" ? r.workedPer! <= 20 && r.workedAfter! <= 180 : (r.give === "YEARLY" || r.give === "MONTHLY") && r.days >= 1500));
  if (!annual.length) out.push("No paid leave that carries over gives at least one day for every 20 worked, or 15 a year.");
  if (!annual.some((r) => r.carry === null || r.carry >= 3000)) out.push("Unused annual leave should carry over up to 30 days, or 45 in some states.");
  for (const [word, days, said] of [["matern", 182, "Maternity leave is 26 weeks for the first two children."], ["adopt", 84, "Adoption leave is 12 weeks."], ["miscarr", 42, "Leave after a miscarriage is 6 weeks."]] as const) {
    if (!now.some((r) => r.type.name.toLowerCase().includes(word) && r.days >= days * 100 && r.countsOff)) out.push(said);
  }
  return out;
}

/* ------------------------------ Who has which ------------------------------ */

/** People the viewer looks after who work here on that day and have no policy, apart from contractors, who get no leave by default, and off-role people, who get none from us. */
export async function withoutPolicy(v: Viewer, day: Day): Promise<{ id: string; number: string; name: string }[]> {
  const { people } = await timelines(prisma, null, v.today, { rostersFrom: v.today });
  const none = [...people.values()].filter((p) => p.joinedOn <= day && (!p.lastDay || p.lastDay >= day) && p.ours(day) && p.at(day).EMPLOYMENT_TYPE !== "CONTRACTOR" && !policyOn(p, day));
  if (!none.length) return [];
  const mine = new Set((await findPeople(v, none.map((p) => p.id), "full")).map((p) => p.id));
  return none.filter((p) => mine.has(p.id)).map(({ id, number, name }) => ({ id, number, name }));
}

/** How many people would get another policy, pattern or way of marking that day if a group had these rules. */
export async function movedBy(groupId: string, rules: Rules, day: Day): Promise<number> {
  const [now, then] = await Promise.all([timelines(prisma, null, day, { rostersFrom: day }), timelines(prisma, null, day, { rostersFrom: day, instead: { groupId, rules } })]);
  return [...now.people.values()].filter((p) => {
    const q = then.people.get(p.id)!;
    return (!p.lastDay || p.lastDay >= day) && (policyOn(p, day)?.id !== policyOn(q, day)?.id || p.patternOn(day).days.join() !== q.patternOn(day).days.join() || p.marksBy(day)?.id !== q.marksBy(day)?.id);
  }).length;
}

/** "From 1 Jan 2027", for the pages. */
export const policyState = (p: { startsOn: Date | null; endsOn: Date | null }, today: Day): string =>
  !p.startsOn ? "Not switched on" : p.endsOn && toDay(p.endsOn) < today ? `Ended ${showDay(toDay(p.endsOn))}` : `${toDay(p.startsOn) > today ? "From" : "Since"} ${showDay(toDay(p.startsOn))}${p.endsOn ? ` until ${showDay(toDay(p.endsOn))}` : ""}`;
