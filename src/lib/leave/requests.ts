/**
 * Asking for leave, answering, cancelling and recounting (time-and-exit, DESIGN section 5). Days are held from the moment of asking.
 * Each save holds that person's leave, looks again and then writes the request, its half days and its entries together, so pressing
 * twice, or two people at once, uses the days once (AC-A6). Outside someone's access a request is "not found".
 */
import type { Prisma } from "@prisma/client";
import { isId } from "../access";
import { prisma } from "../db";
import { companyZone, findPerson, inScope, type Viewer } from "../people/access";
import { Refused, type Tx } from "../people/changes";
import { addDays, isDay, toDay, todayIn, type Day } from "../people/fields";
import { cost, daysBetween, type DayKind, type Half } from "../time/calendar";
import { timelines, type Db } from "../time/timeline";
import { balanceOn, leaveYears, policyOn, ruleOn, take, yearOf, type Entry } from "./balance";
import { leaveOf, leaveWrite, theirs, why, writeEntries, type Leave } from "./entries";

export type AskInput = { typeId: string; fromDay: Day; toDay: Day; fromHalf: boolean; toHalf: boolean; restUnpaid: boolean; note: string; formKey: string };
type Rule = Prisma.LeaveRuleGetPayload<object>;
type Request = Prisma.LeaveRequestGetPayload<{ include: { days: true } }>;

const HALF = 50;
const PAST_DAYS = 31; // how far back someone may report leave themselves, such as after being ill
export const AHEAD = 731; // days: a balance is worked out year by year until its date, so a far one would hold up everybody
const gone = () => new Refused("That request was not found. Reload the page.");
const log = (tx: Tx, actorId: string | null, action: string, entityId: string, meta: Prisma.InputJsonObject = {}) =>
  tx.auditLog.create({ data: { actorId, action: `leave.${action}`, entity: "leave-request", entityId, meta } });
const n = (days: number) => `${days} ${days === 1 ? "day" : "days"}`;

/* ------------------------------ What a request would use ------------------------------ */

export type Plan = { days: number; free: DayKind[]; short: number; after: number | null; unpaidOffered: boolean; problem: string | null };
type Worked = Plan & { rule: Rule | null; rows: { typeId: string; half: Half }[]; entries: Entry[] };

async function work(db: Db, l: Leave, x: AskInput, today: Day, byHr: boolean): Promise<Worked> {
  const none: Worked = { days: 0, free: [], short: 0, after: null, unpaidOffered: false, problem: null, rule: null, rows: [], entries: [] };
  const no = (problem: string, more: Partial<Worked> = {}): Worked => ({ ...none, ...more, problem });
  const [who, they] = byHr ? ["They", "their"] : ["You", "your"];
  if (!isDay(x.fromDay) || !isDay(x.toDay)) return no("Enter both dates as real dates.");
  if (x.toDay < x.fromDay) return no("It ends before it starts.");
  if (daysBetween(x.fromDay, x.toDay) > 366) return no("Ask for at most a year at once.");
  if (x.toDay > addDays(today, AHEAD)) return no("That is too far ahead. Choose days within two years.");
  const p = l.person;
  if (x.fromDay < p.joinedOn || (p.lastDay && x.toDay > p.lastDay)) return no(`${who} ${byHr ? "don’t" : "won’t"} work here on all of those days.`);
  const policy = policyOn(p, x.fromDay);
  if (!policy) return no(byHr ? "No leave policy covers them on that day." : "Leave isn’t set up for you on that day. Ask HR.");
  const found = isId(x.typeId) ? ruleOn(policy, x.typeId, x.fromDay) : null;
  if (!found) return no("Choose a kind of leave from the list.");
  const rule = await db.leaveRule.findUniqueOrThrow({ where: { id: found.id } });
  // A move in the middle may bring a policy without it.
  const lost = p.spans.find((s) => s.from > x.fromDay && s.from <= x.toDay && !ruleOn(s.policy, x.typeId, s.from));
  if (lost) return no(`This kind of leave ends for ${byHr ? "them" : "you"} when ${they} policy changes on ${lost.from}. Ask for the days before it.`);

  const { half, free } = cost(p.days(x.fromDay, x.toDay), x, rule.countsOff);
  const days = half.length / 2;
  const unpaid = await db.leaveType.findMany({ where: { paid: false }, select: { id: true } });
  const unpaidId = unpaid.find((t) => t.id !== x.typeId && ruleOn(policy, t.id, x.fromDay)?.give === "NONE")?.id;
  const known = { days, free, rule, unpaidOffered: !!unpaidId };
  if (!byHr) {
    if (!rule.canAsk) return no("Ask HR for this kind of leave.", known);
    if (rule.noticeDays && x.fromDay < addDays(today, rule.noticeDays)) return no(`Ask for this at least ${n(rule.noticeDays)} before.`, known);
    if (x.fromDay < addDays(today, -PAST_DAYS)) return no("That is too long ago. Ask HR to record it.", known);
    const open = new Date(p.joinedOn);
    open.setUTCMonth(open.getUTCMonth() + rule.waitMonths);
    if (rule.waitMonths && x.fromDay < toDay(open)) return no(`You can use this from ${rule.waitMonths} months after joining.`, known);
  }
  if (!rule.halfDays && (x.fromHalf || x.toHalf)) return no("This kind of leave is for whole days.", known);
  if (!half.length) return no(byHr ? "They are already free on those days." : "You are already free on those days.", known);
  if (!byHr && rule.mostAtOnce !== null && days > rule.mostAtOnce) return no(`This is for at most ${n(rule.mostAtOnce)} in one go.`, known);
  const booked = await db.leaveDay.findMany({ where: { employeeId: p.id, day: { gte: new Date(x.fromDay), lte: new Date(x.toDay) } }, orderBy: { day: "asc" }, select: { day: true, part: true } });
  const clash = booked.find((b) => half.some((h) => h.day === toDay(b.day) && h.part === b.part));
  if (clash) return no(`${who} already have leave on ${toDay(clash.day)}.`, known);

  const on = (typeId: string, halves: Half[]) => halves.map((h) => ({ typeId, half: h }));
  if (rule.give === "NONE") return { ...none, ...known, rows: on(x.typeId, half) };
  const { entries, short } = take(p, l.entries, x.typeId, half);
  const left = (more: Entry[]) => balanceOn(p, [...l.entries, ...more], x.toDay).get(x.typeId) ?? 0;
  const enough = { ...none, ...known, short: short.length / 2, after: left(entries), rows: on(x.typeId, half), entries };
  if (!short.length) return enough;
  if (x.restUnpaid && unpaidId) {
    const rest = new Set(short);
    return { ...enough, rows: half.map((h) => ({ typeId: rest.has(h) ? unpaidId : x.typeId, half: h })) };
  }
  // The rest anyway, by HR: given with it when that is what the policy says (26 weeks), otherwise below zero, with a reason (BR-4).
  const years = leaveYears(p, x.toDay);
  const more = [...Map.groupBy(short, (h) => yearOf(years, h.day)!.from)].flatMap(([year, halves]): Entry[] => {
    const at = { typeId: x.typeId, year, lapsesOn: null, key: null };
    const gives = rule.give === "HAND" && short.length * HALF <= rule.days;
    return [...(gives ? [{ ...at, amount: halves.length * HALF, kind: "GIVEN" as const, on: halves[0].day }] : []),
      ...[...Map.groupBy(halves, (h) => h.day)].map(([day, h]) => ({ ...at, amount: -HALF * h.length, kind: "TAKEN" as const, on: day }))];
  });
  const all = { ...enough, after: left([...entries, ...more]), entries: [...entries, ...more] };
  if (byHr && (more.some((e) => e.kind === "GIVEN") || x.note.trim())) return all;
  return { ...enough, problem: byHr ? `They don’t have enough: ${n(short.length / 2)} of ${days} ${short.length === 2 ? "is" : "are"} not covered. Give a reason to record it anyway.` : `You don’t have enough: ${n(short.length / 2)} of ${days} ${short.length === 2 ? "is" : "are"} not covered.${unpaidId ? " You can ask for the rest as unpaid." : ""}` };
}

/** What asking would do, while the form is filled in. For HR, for someone else. */
export async function plan(v: Viewer, x: AskInput, employeeId?: string): Promise<Plan> {
  const id = employeeId === undefined ? v.employeeId : (await theirs(v, employeeId)).id;
  if (!id) throw new Refused("Employee not found.");
  const { days, free, short, after, unpaidOffered, problem } = await work(prisma, (await leaveOf(prisma, [id], v.today)).get(id)!, x, v.today, employeeId !== undefined);
  return { days, free, short, after, unpaidOffered, problem };
}

/** The viewer's own request, or HR recording it for someone, which needs no answer. One form is one request. */
export async function ask(v: Viewer, x: AskInput, employeeId?: string): Promise<string> {
  const byHr = employeeId !== undefined, id = byHr ? (await theirs(v, employeeId)).id : v.employeeId;
  if (!id) throw new Refused("Employee not found.");
  if (!x.formKey || x.formKey.length > 64) throw new Refused("Reload the page and try again.");
  if (x.note.length > 500) throw new Refused("That note is too long. Use at most 500 characters.");
  return leaveWrite([id], async (tx) => {
    const same = await tx.leaveRequest.findUnique({ where: { employeeId_formKey: { employeeId: id, formKey: x.formKey } }, select: { id: true } });
    if (same) return same.id;
    const w = await work(tx, (await leaveOf(tx, [id], v.today)).get(id)!, x, v.today, byHr);
    if (w.problem) throw new Refused(w.problem);
    const { typeId, fromHalf, toHalf, formKey } = x;
    const r = await tx.leaveRequest.create({
      data: { employeeId: id, typeId, ruleId: w.rule!.id, fromDay: new Date(x.fromDay), toDay: new Date(x.toDay), fromHalf, toHalf, note: x.note.trim() || null, formKey, createdById: v.userId, ...(byHr && { state: "APPROVED", answeredById: v.userId, answeredAt: new Date() }) },
      select: { id: true },
    });
    await tx.leaveDay.createMany({ data: w.rows.map(({ typeId: t, half }) => ({ requestId: r.id, employeeId: id, typeId: t, day: new Date(half.day), part: half.part })) });
    await writeEntries(tx, id, w.entries, { requestId: r.id });
    await log(tx, v.userId, byHr ? "record" : "ask", r.id, { employeeId: id, typeId, fromDay: x.fromDay, toDay: x.toDay, days: w.days });
    return r.id;
  });
}

/* ------------------------------ Answering ------------------------------ */

/** Anyone above them, or HR who may see them. Never the person (BR-1). */
export async function mayAnswer(v: Viewer, employeeId: string): Promise<boolean> {
  if (v.selves.includes(employeeId)) return false;
  if (v.reports.includes(employeeId)) return true;
  const p = v.scope && (await findPerson(v, employeeId, "full"));
  return !!p && inScope(v.scope, p);
}

/** Of these people, who is leaving: a last day or notice on the record, or a resignation HR hasn't confirmed. What HR prepares isn't told here. */
async function leavingOf(db: Db, ids: string[], today: Day): Promise<Set<string>> {
  const rows = await db.employmentPeriod.findMany({
    where: { employeeId: { in: ids }, AND: [{ OR: [{ lastDay: null }, { lastDay: { gte: new Date(today) } }] }, { OR: [{ lastDay: { not: null } }, { noticeFrom: { not: null } }, { exits: { some: { state: "ASKED", kind: "RESIGNED" } } }] }] },
    select: { employeeId: true },
  });
  return new Set(rows.map((r) => r.employeeId));
}

/** The request, held, for someone who may answer it. */
async function held<T>(v: Viewer, id: string, may: (employeeId: string) => Promise<boolean>, fn: (tx: Tx, r: Request) => Promise<T>): Promise<T> {
  const r = isId(id) ? await prisma.leaveRequest.findUnique({ where: { id }, select: { employeeId: true } }) : null;
  if (!r || !(await may(r.employeeId))) throw gone();
  return leaveWrite([r.employeeId], async (tx) => {
    const now = await tx.leaveRequest.findUnique({ where: { id }, include: { days: true } });
    if (!now) throw gone();
    return fn(tx, now);
  });
}

/** Gives back these half days: the same kind, year and end date they were taken from. Days that were given only for this request go too. */
async function giveBack(tx: Tx, r: Request, days: Request["days"]) {
  const rows = (await tx.leaveEntry.findMany({ where: { requestId: r.id } })).map((e) => ({ ...e, year: toDay(e.year), on: toDay(e.on), lapsesOn: e.lapsesOn && toDay(e.lapsesOn) }));
  const back: Entry[] = [];
  for (const [at, same] of Map.groupBy(days, (d) => `${toDay(d.day)} ${d.typeId}`)) {
    let owed = same.length * HALF;
    const used = Map.groupBy(rows.filter((e) => `${e.on} ${e.typeId}` === at && (e.kind === "TAKEN" || e.kind === "RETURNED")), (e) => `${e.year} ${e.lapsesOn}`);
    for (const [e, ...others] of used.values()) {
      const amount = Math.min(owed, -[e, ...others].reduce((a, b) => a + b.amount, 0));
      if (amount <= 0) continue;
      back.push({ typeId: e.typeId, year: e.year, amount, kind: "RETURNED", on: e.on, lapsesOn: e.lapsesOn, key: null });
      owed -= amount;
    }
  }
  for (const [key, same] of Map.groupBy(back, (e) => `${e.year} ${e.typeId}`)) {
    const given = rows.filter((e) => `${e.year} ${e.typeId}` === key && (e.kind === "GIVEN" || e.kind === "CORRECTED"));
    const amount = Math.min(given.reduce((a, b) => a + b.amount, 0), same.reduce((a, b) => a + b.amount, 0));
    if (amount > 0) back.push({ typeId: same[0].typeId, year: same[0].year, amount: -amount, kind: "CORRECTED", on: given[0].on, lapsesOn: null, key: null });
  }
  await tx.leaveDay.deleteMany({ where: { id: { in: days.map((d) => d.id) } } });
  await writeEntries(tx, r.employeeId, back, { requestId: r.id });
}

const SAID: Record<string, string> = { APPROVED: "approved", DECLINED: "turned down", CANCELLED: "cancelled" };

/** Each on its own: one that can't be answered doesn't stop the rest. A manager's yes for someone who is leaving goes on to HR (FR-B14): `toHr` counts them. */
export async function answer(v: Viewer, ids: string[], yes: boolean, reason = ""): Promise<{ done: number; toHr: number; refused: { id: string; why: string }[] }> {
  const said = yes ? null : why(reason, "Say why you turn it down. They read this.");
  const refused: { id: string; why: string }[] = [];
  let toHr = 0;
  for (const id of new Set(ids)) {
    let hr = false;
    try {
      await held(v, id, async (e) => { hr = await mayAnswer({ ...v, reports: [] }, e); return hr || mayAnswer(v, e); }, async (tx, r) => {
        if (r.state !== "WAITING") throw new Refused(`This request is already ${SAID[r.state]}.`);
        if (r.answeredById && !hr) throw new Refused("A manager has agreed. HR answers next, because they are leaving.");
        if (yes && !hr && (await leavingOf(tx, [r.employeeId], v.today)).size) {
          await tx.leaveRequest.update({ where: { id }, data: { answeredById: v.userId, answeredAt: new Date() }, select: { id: true } });
          await log(tx, v.userId, "agree", id, { employeeId: r.employeeId });
          toHr++;
          return;
        }
        await tx.leaveRequest.update({ where: { id }, data: { state: yes ? "APPROVED" : "DECLINED", answeredById: v.userId, answeredAt: new Date(), answer: said }, select: { id: true } });
        if (!yes) await giveBack(tx, r, r.days);
        await log(tx, v.userId, yes ? "approve" : "decline", id, { employeeId: r.employeeId, from: "WAITING", ...(said && { why: said }) });
      });
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
      refused.push({ id, why: e.message });
    }
  }
  return { done: new Set(ids).size - refused.length, toHr, refused };
}

/* ------------------------------ Cancelling ------------------------------ */

async function endAt(tx: Tx, r: Request, from: Day) {
  await giveBack(tx, r, r.days.filter((d) => toDay(d.day) >= from));
  const whole = from <= toDay(r.fromDay);
  await tx.leaveRequest.update({ where: { id: r.id }, data: whole ? { state: "CANCELLED", cancelFrom: null } : { toDay: new Date(addDays(from, -1)), toHalf: false, cancelFrom: null }, select: { id: true } });
}

/** The viewer's own leave, or someone's by HR. Once it has started the approver agrees first; `from` keeps the days before it. */
export async function cancelLeave(v: Viewer, id: string, from?: Day): Promise<"cancelled" | "asked"> {
  const mine = async (e: string) => e === v.employeeId || (!v.selves.includes(e) && !!v.scope && (await mayAnswer({ ...v, reports: [] }, e)));
  return held(v, id, mine, async (tx, r) => {
    if (r.state !== "WAITING" && r.state !== "APPROVED") throw new Refused(`This request is already ${SAID[r.state]}.`);
    const [start, end] = [toDay(r.fromDay), toDay(r.toDay)], day = from ?? start;
    if (!isDay(day) || day < start || day > end) throw new Refused("Choose a day inside the leave.");
    if (r.employeeId === v.employeeId && r.state === "APPROVED" && start <= v.today) {
      await tx.leaveRequest.update({ where: { id }, data: { cancelFrom: new Date(day) }, select: { id: true } });
      await log(tx, v.userId, "cancel.ask", id, { employeeId: r.employeeId, from: day });
      return "asked";
    }
    await endAt(tx, r, day);
    await log(tx, v.userId, "cancel", id, { employeeId: r.employeeId, from: day });
    return "cancelled";
  });
}

export const answerCancel = (v: Viewer, id: string, yes: boolean): Promise<void> =>
  held(v, id, (e) => mayAnswer(v, e), async (tx, r) => {
    if (!r.cancelFrom || r.state !== "APPROVED") throw new Refused("This was already answered.");
    const from = toDay(r.cancelFrom);
    if (yes) await endAt(tx, r, from);
    else await tx.leaveRequest.update({ where: { id }, data: { cancelFrom: null }, select: { id: true } });
    await log(tx, v.userId, yes ? "cancel.approve" : "cancel.refuse", id, { employeeId: r.employeeId, from });
  });

/* ------------------------------ Recounting ------------------------------ */

type Counted = { r: Request; back: Request["days"]; more: number };
/** For leave that is still ahead, wholly or in part: half days it no longer needs, and how many it lacks. Past days stay (FR-A17). */
async function count(db: Db, today: Day, where: Prisma.LeaveRequestWhereInput): Promise<Counted[]> {
  const ahead = await db.leaveRequest.findMany({ where: { ...where, state: { in: ["WAITING", "APPROVED"] }, toDay: { gt: new Date(today) } }, include: { days: true, rule: { select: { countsOff: true } } } });
  if (!ahead.length) return [];
  const { people } = await timelines(db, [...new Set(ahead.map((r) => r.employeeId))], today, { rostersFrom: ahead.map((r) => toDay(r.fromDay)).sort()[0] });
  return ahead.flatMap((r) => {
    const now = cost(people.get(r.employeeId)!.days(toDay(r.fromDay), toDay(r.toDay)), r, r.rule?.countsOff ?? false).half.filter((h) => h.day > today);
    const need = new Set(now.map((h) => `${h.day} ${h.part}`)), have = r.days.filter((d) => toDay(d.day) > today);
    const back = have.filter((d) => !need.has(`${toDay(d.day)} ${d.part}`)), more = need.size - (have.length - back.length);
    return back.length || more ? [{ r, back, more }] : [];
  });
}

/**
 * After a holiday, a pattern, a group or someone's place changed. The hourly job runs it for everyone, so no change has to remember to;
 * pages that change one of these run it at once. Days no longer needed go back. Days it would need more are never taken: HR sees them.
 */
export async function recount(today: Day, employeeIds?: string[]): Promise<{ changed: string[] }> {
  const some = (await count(prisma, today, employeeIds ? { employeeId: { in: employeeIds } } : {})).filter((c) => c.back.length);
  const changed: string[] = [];
  for (const id of some.map((c) => c.r.id)) {
    await leaveWrite([some.find((c) => c.r.id === id)!.r.employeeId], async (tx) => {
      const [c] = await count(tx, today, { id });
      if (!c?.back.length) return;
      await giveBack(tx, c.r, c.back);
      await tx.leaveRequest.update({ where: { id }, data: { recountedAt: new Date(), ...(c.back.length === c.r.days.length && !c.more && { state: "CANCELLED", cancelFrom: null }) }, select: { id: true } });
      await log(tx, null, "recount", id, { employeeId: c.r.employeeId, returned: c.back.length / 2 });
      changed.push(id);
    });
  }
  return { changed };
}

/** Leave that would now need more days than it took: a holiday was taken away, or someone moved. For HR to settle with them. */
export async function needMore(v: Viewer): Promise<{ id: string; employeeId: string; name: string; fromDay: Day; toDay: Day; days: number }[]> {
  if (!v.scope) return [];
  const rows = (await count(prisma, v.today, {})).filter((c) => c.more > 0);
  const out = [];
  for (const { r, more } of rows) {
    const p = await findPerson(v, r.employeeId, "full");
    if (p && inScope(v.scope, p)) out.push({ id: r.id, employeeId: p.id, name: p.name, fromDay: toDay(r.fromDay), toDay: toDay(r.toDay), days: more / 2 });
  }
  return out;
}

/* ------------------------------ Lists ------------------------------ */

type Here = { id: string; name: string; number: string; managerId: string | null; status: string; entityId: string | null; locationId: string | null };
const everyoneHere = (day: Day) => prisma.$queryRaw<Here[]>`SELECT "id", "name", "number", "managerId", "status", "entityId", "locationId" FROM employees_as_of(${day}::date) ORDER BY "name", "id"`;

export type Waiting = {
  id: string; employeeId: string; name: string; number: string; type: string; note: string | null; fromDay: Day; toDay: Day; fromHalf: boolean; toHalf: boolean; days: number; unpaid: number; after: number | null;
  askedOn: Day; cancelFrom: Day | null; away: { name: string; from: Day; to: Day }[]; needsDocument: boolean; files: { id: string; name: string }[];
  place: string | null; // where they work today, whose working days decide what is late
  leaving: boolean; agreedBy: string | null; // their manager has said yes, and HR answers next (FR-B14)
};

/**
 * Whose answer something waits for. First the direct manager's; also that of the next one up who is here and of HR when there is no manager,
 * the manager is away today, or it has waited three days.
 */
export async function answerers(v: Viewer) {
  const [everyone, awayToday, zone] = await Promise.all([everyoneHere(v.today), prisma.leaveDay.findMany({ where: { day: new Date(v.today), request: { state: "APPROVED" } }, select: { employeeId: true } }), companyZone()]);
  const at = new Map(everyone.map((p) => [p.id, p])), off = new Set(awayToday.map((a) => a.employeeId));
  const absent = (id: string) => off.has(id) || at.get(id)?.status === "left";
  const waits = (employeeId: string, askedAt: Date) => {
    const p = at.get(employeeId)!, manager = p.managerId, waited = daysBetween(todayIn(zone, askedAt), v.today) >= 3;
    let up = manager;
    for (let i = 0; up && absent(up) && i < 50; i++) up = at.get(up)?.managerId ?? null;
    const holders = [manager, up, ...(waited && manager ? [at.get(manager)?.managerId] : [])];
    return (v.reports.includes(p.id) && holders.includes(v.employeeId)) || (inScope(v.scope, p) && (!manager || absent(manager) || waited));
  };
  return { everyone, at, zone, waits };
}

/** What waits for the viewer's answer. `all`: everything HR may answer, whoever it waits for. */
export async function waitingFor(v: Viewer, all = false): Promise<Waiting[]> {
  if (!v.scope && !v.reports.length) return [];
  const rows = await prisma.leaveRequest.findMany({
    where: { OR: [{ state: "WAITING" }, { state: "APPROVED", cancelFrom: { not: null } }], employeeId: { notIn: v.selves } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    include: { type: true, rule: { select: { documentAfter: true } }, days: { select: { typeId: true } }, files: { select: { id: true, name: true } } },
  });
  if (!rows.length) return [];
  const { everyone, at, zone, waits } = await answerers(v);
  const mine = rows.filter((r) => (all || (r.state === "WAITING" && r.answeredById) ? inScope(v.scope, at.get(r.employeeId)!) : waits(r.employeeId, r.createdAt)));
  if (!mine.length) return [];
  const agreed = mine.flatMap((r) => (r.state === "WAITING" && r.answeredById) || []);
  const [leave, leaving, users] = await Promise.all([
    leaveOf(prisma, [...new Set(mine.map((r) => r.employeeId))], v.today), leavingOf(prisma, mine.map((r) => r.employeeId), v.today),
    agreed.length ? prisma.user.findMany({ where: { id: { in: agreed } }, select: { id: true, name: true } }) : [],
  ]);
  const teams = Map.groupBy(everyone, (p) => p.managerId);
  const [first, last] = [mine.reduce((a, r) => (r.fromDay < a ? r.fromDay : a), mine[0].fromDay), mine.reduce((a, r) => (r.toDay > a ? r.toDay : a), mine[0].toDay)];
  const others = await prisma.leaveRequest.findMany({ where: { state: "APPROVED", fromDay: { lte: last }, toDay: { gte: first } }, orderBy: { fromDay: "asc" }, select: { employeeId: true, fromDay: true, toDay: true } });
  return mine.map((r) => {
    const p = at.get(r.employeeId)!, l = leave.get(p.id)!, days = r.days.length / 2;
    const team = new Set((p.managerId ? teams.get(p.managerId) ?? [] : []).map((t) => t.id).filter((id) => id !== p.id));
    const hr = inScope(v.scope, p);
    return {
      id: r.id, employeeId: p.id, name: p.name, number: p.number, fromDay: toDay(r.fromDay), toDay: toDay(r.toDay), fromHalf: r.fromHalf, toHalf: r.toHalf, days,
      // Of a private kind, a manager learns only the dates (D6).
      ...(r.type.private && !hr ? { type: "Away", note: null, after: null, unpaid: 0 } : { type: r.type.name, unpaid: r.days.filter((d) => d.typeId !== r.typeId).length / 2, note: r.note, after: ruleOn(policyOn(l.person, toDay(r.fromDay)), r.typeId, toDay(r.fromDay))?.give === "NONE" ? null : balanceOn(l.person, l.entries, toDay(r.toDay)).get(r.typeId) ?? 0 }),
      askedOn: todayIn(zone, r.createdAt), cancelFrom: r.cancelFrom && toDay(r.cancelFrom),
      away: others.filter((o) => team.has(o.employeeId) && o.fromDay <= r.toDay && o.toDay >= r.fromDay).map((o) => ({ name: at.get(o.employeeId)!.name, from: toDay(o.fromDay), to: toDay(o.toDay) })),
      needsDocument: (hr || !r.type.private) && r.rule?.documentAfter != null && days > r.rule.documentAfter && !r.files.length,
      place: p.locationId, leaving: leaving.has(p.id), agreedBy: r.state === "WAITING" && r.answeredById ? users.find((u) => u.id === r.answeredById)?.name ?? "Their manager" : null,
      files: hr ? r.files : [], // documents are for HR, never the manager (BR-9)
    };
  });
}

export type TeamRow = { name: string; days: { day: Day; is: "work" | "away" | "half" | "holiday" | "off"; holiday?: string }[] };
export const TEAM_PAGE = 50;
/** A month of the viewer's own team, or of everyone under them, a page at a time. Only ever "Away", never which kind (D5). */
export async function teamAway(v: Viewer, month: string, who: "colleagues" | "reports", page: number, size = TEAM_PAGE): Promise<{ total: number; rows: TeamRow[] }> {
  const from = `${month}-01`;
  if (!isDay(from) || !v.employeeId) return { total: 0, rows: [] };
  const to = addDays(toDay(new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 1))), -1);
  const everyone = (await everyoneHere(v.today)).filter((p) => p.status === "active" || p.status === "notice");
  const manager = everyone.find((p) => p.id === v.employeeId)?.managerId;
  const under = new Set(v.reports);
  const all = everyone.filter((p) => (who === "reports" ? under.has(p.id) : p.id === v.employeeId || (manager && (p.id === manager || p.managerId === manager))));
  const total = all.length, team = all.slice((page - 1) * size, page * size);
  if (!team.length) return { total, rows: [] };
  const ids = team.map((p) => p.id);
  const [{ people }, away] = await Promise.all([
    timelines(prisma, ids, v.today),
    prisma.leaveDay.findMany({ where: { employeeId: { in: ids }, day: { gte: new Date(from), lte: new Date(to) }, request: { state: "APPROVED" } }, select: { employeeId: true, day: true } }),
  ]);
  const halves = new Map<string, number>();
  for (const a of away) { const k = `${a.employeeId} ${toDay(a.day)}`; halves.set(k, (halves.get(k) ?? 0) + 1); }
  return { total, rows: team.map((p) => ({
    name: p.name,
    days: people.get(p.id)!.days(from, to).map((d) => {
      const h = halves.get(`${p.id} ${d.day}`) ?? 0;
      return h ? { day: d.day, is: h >= Math.max(1, d.work) ? "away" as const : "half" as const } : d.holiday !== undefined ? { day: d.day, is: "holiday" as const, holiday: d.holiday } : { day: d.day, is: d.work ? "work" as const : "off" as const };
    }),
  })) };
}
