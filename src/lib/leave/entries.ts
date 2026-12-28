/**
 * Writing leave entries (time-and-exit, DESIGN section 5, ADR-010): the hourly grants, HR's corrections and given days, and the year end.
 * What is due comes from project() in balance.ts, the same that shows a later balance. One person's leave is written by one save at a time.
 */
import { prisma } from "../db";
import { findPeople, findPerson, mayManage, type Viewer } from "../people/access";
import { Refused, type Tx } from "../people/changes";
import { addDays, isDay, showDay, toDay, type Day } from "../people/fields";
import { timelines, type Db, type Timeline } from "../time/timeline";
import { leaveYears, policyOn, project, ruleOn, yearOf, type Entry, type EntryKind } from "./balance";

export type Leave = { person: Timeline; entries: Entry[] };

/** These people's leave, or everyone's: who they are over time, and every entry. */
export async function leaveOf(db: Db, ids: string[] | null, today: Day): Promise<Map<string, Leave>> {
  const [{ people }, rows] = await Promise.all([
    timelines(db, ids, today),
    db.leaveEntry.findMany({ where: ids ? { employeeId: { in: ids } } : {}, orderBy: [{ on: "asc" }, { createdAt: "asc" }], select: { employeeId: true, typeId: true, year: true, amount: true, kind: true, on: true, lapsesOn: true, key: true } }),
  ]);
  const of = Map.groupBy(rows, (r) => r.employeeId);
  return new Map([...people].map(([id, person]) => [id, {
    person,
    entries: (of.get(id) ?? []).map((r) => ({ typeId: r.typeId, year: toDay(r.year), amount: r.amount, kind: r.kind as EntryKind, on: toDay(r.on), lapsesOn: r.lapsesOn && toDay(r.lapsesOn), key: r.key })),
  }]));
}

/** Holds these people's leave until it is saved, in one order, so two saves can't wait for each other. */
export function leaveWrite<T>(ids: string[], fn: (tx: Tx) => Promise<T>): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('leave:' || app_company() || ':' || x)) FROM (SELECT unnest(${[...new Set(ids)].sort()}::text[]) AS x) s`;
    return fn(tx);
  }, { timeout: 30_000, maxWait: 10_000 });
}

export const writeEntries = (tx: Tx, employeeId: string, entries: Entry[], more: { note?: string | null; requestId?: string; importId?: string; createdById?: string } = {}) =>
  tx.leaveEntry.createMany({ data: entries.map(({ made: _, ...e }) => ({ ...e, employeeId, year: new Date(e.year), on: new Date(e.on), lapsesOn: e.lapsesOn ? new Date(e.lapsesOn) : null, ...more })) });

const due = (l: Leave, today: Day) => project(l.person, l.entries, today).filter((e) => e.made === "write");

/** What has become due, for everyone in the company. Running it again, or late, gives the same (AC-A2). */
export async function runLeave(today: Day): Promise<number> {
  const everyone = (await prisma.employee.findMany({ orderBy: { id: "asc" }, select: { id: true } })).map((e) => e.id);
  let written = 0;
  for (let i = 0; i < everyone.length; i += 200) {
    const some = await leaveOf(prisma, everyone.slice(i, i + 200), today);
    const owed = [...some].filter(([, l]) => due(l, today).length).map(([id]) => id);
    for (let j = 0; j < owed.length; j += 25) {
      written += await leaveWrite(owed.slice(j, j + 25), async (tx) => {
        let n = 0;
        // Asked again now that nobody else can write.
        for (const [id, l] of await leaveOf(tx, owed.slice(j, j + 25), today)) n += (await writeEntries(tx, id, due(l, today))).count;
        return n;
      });
    }
  }
  return written;
}

/** Documents go a year after their leave year (BR-9). */
export const purgeLeaveFiles = (today: Day) => prisma.leaveFile.deleteMany({ where: { deleteOn: { lte: new Date(today) } } });

/* ------------------------------ By HR ------------------------------ */

/** Someone whose leave the viewer may change. Never their own (BR-1). */
export async function theirs(v: Viewer, id: string) {
  if (v.selves.includes(id)) throw new Refused("You can’t change your own leave. Ask a Company Admin or another HR user.");
  const p = await findPerson(v, id, "full");
  if (!p || !mayManage(v, p)) throw new Refused("Employee not found.");
  return p;
}
export const why = (s: string, ask = "Say why. It stays in the history.") => {
  const t = s.trim();
  if (!t || t.length > 500) throw new Refused(t ? "That is too long. Use at most 500 characters." : ask);
  return t;
};

async function byHand(v: Viewer, employeeId: string, typeId: string, amount: number, reason: string, entry: (l: Leave) => Pick<Entry, "kind" | "lapsesOn">) {
  await theirs(v, employeeId);
  const note = why(reason);
  if (!Number.isInteger(amount) || !amount || Math.abs(amount) > 36600) throw new Refused("Enter a number of days, up to 366.");
  await leaveWrite([employeeId], async (tx) => {
    const l = (await leaveOf(tx, [employeeId], v.today)).get(employeeId)!;
    const y = yearOf(leaveYears(l.person, v.today), v.today), policy = policyOn(l.person, v.today);
    if (!(await tx.leaveType.findUnique({ where: { id: typeId }, select: { id: true } }))) throw new Refused("Choose a kind of leave from the list.");
    if (!y || !policy) throw new Refused("They have no leave policy today.");
    if (ruleOn(policy, typeId, v.today)?.give === "NONE") throw new Refused("There is no balance kept for this kind of leave.");
    const e = entry(l);
    await writeEntries(tx, employeeId, [{ typeId, year: y.from, amount, on: v.today, key: null, ...e }], { note, createdById: v.userId });
    await tx.auditLog.create({ data: { actorId: v.userId, action: e.kind === "GIVEN" ? "leave.give" : "leave.correct", entity: "employee", entityId: employeeId, meta: { typeId, amount, note, lapsesOn: e.lapsesOn } } });
  });
}
export const correct = (v: Viewer, employeeId: string, typeId: string, amount: number, reason: string) => byHand(v, employeeId, typeId, amount, reason, () => ({ kind: "CORRECTED", lapsesOn: null }));

/** Days on top, such as for working on a holiday. Without an end date, the policy's own. */
export const give = (v: Viewer, employeeId: string, typeId: string, amount: number, reason: string, lapsesOn: Day | null) =>
  byHand(v, employeeId, typeId, amount, reason, (l) => {
    if (amount <= 0) throw new Refused("Enter how many days to give.");
    if (lapsesOn !== null && (!isDay(lapsesOn) || lapsesOn < v.today)) throw new Refused("The day they lapse has to be today or later.");
    const after = ruleOn(policyOn(l.person, v.today), typeId, v.today)?.lapseDays;
    return { kind: "GIVEN", lapsesOn: lapsesOn ?? (after ? addDays(v.today, after) : null) };
  });

/* ------------------------------ Optional holidays ------------------------------ */

/** The viewer takes an optional holiday, or gives it up, before the day. The caller recounts their leave after it. */
export async function pickHoliday(v: Viewer, holidayId: string, take: boolean): Promise<void> {
  const id = v.employeeId;
  if (!id) throw new Refused("Holiday not found.");
  await leaveWrite([id], async (tx) => {
    const h = await tx.holiday.findUnique({ where: { id: holidayId }, select: { day: true, locationId: true, optional: true } });
    const p = (await timelines(tx, [id], v.today)).people.get(id)!, day = h && toDay(h.day);
    if (!h?.optional || !day || p.at(day).LOCATION !== h.locationId) throw new Refused("Holiday not found.");
    if (day <= v.today) throw new Refused("That day has started or has passed.");
    if (!take) {
      // The day went back to their balance when they took the holiday, and Axiom never takes days by itself.
      const over = await tx.leaveRequest.count({ where: { employeeId: id, state: { in: ["WAITING", "APPROVED"] }, fromDay: { lte: h.day }, toDay: { gte: h.day } } });
      if (over) throw new Refused("You have leave over that day. Cancel the leave first, then give up the holiday and ask again.");
      return void (await tx.holidayPick.deleteMany({ where: { holidayId, employeeId: id } }));
    }
    const y = yearOf(leaveYears(p, day), day), policy = policyOn(p, day);
    const most = policy ? (await tx.leavePolicy.findUniqueOrThrow({ where: { id: policy.id }, select: { optionalHolidays: true } })).optionalHolidays : 0;
    const have = y ? await tx.holidayPick.count({ where: { employeeId: id, holidayId: { not: holidayId }, holiday: { day: { gte: new Date(y.from), lte: new Date(y.to) } } } }) : 0;
    if (have >= most) throw new Refused(most ? `You can take ${most} optional ${most === 1 ? "holiday" : "holidays"} a year. Give one up first.` : "Your policy has no optional holidays.");
    await tx.holidayPick.upsert({ where: { holidayId_employeeId: { holidayId, employeeId: id } }, update: {}, create: { holidayId, employeeId: id }, select: { id: true } });
  });
}

/* ------------------------------ Year end ------------------------------ */

export type YearEnd = { employeeId: string; number: string; name: string; typeId: string; year: Day; to: Day; left: number; carry: number; encash: number; lapse: number };

/** What each finished year would carry, lapse and mark for encashment. Used as it stands until HR confirms. */
function ended(l: Leave, today: Day): YearEnd[] {
  const { id, number, name } = l.person;
  const open = Map.groupBy(project(l.person, l.entries, today).filter((e) => e.made === "confirm" && !(e.kind === "CARRIED" && e.year === e.on)), (e) => `${e.year} ${e.typeId}`);
  return [...open.values()].map((rows) => {
    const of = (kind: EntryKind) => 0 - rows.filter((e) => e.kind === kind).reduce((n, e) => n + e.amount, 0);
    const [carry, encash, lapse] = [of("CARRIED"), of("ENCASH"), of("LAPSED")];
    return { employeeId: id, number, name, typeId: rows[0].typeId, year: rows[0].year, to: rows[0].on, left: carry + encash + lapse, carry, encash, lapse };
  }).sort((a, b) => (a.year < b.year ? -1 : a.year > b.year ? 1 : 0));
}

/** Of these people, or of everyone, those whose leave the viewer may change. */
async function managed(v: Viewer, ids: string[]): Promise<string[]> {
  return v.scope ? (await findPeople(v, ids, "full")).filter((p) => mayManage(v, p)).map((p) => p.id) : [];
}

export async function yearEnd(v: Viewer): Promise<YearEnd[]> {
  if (!v.scope) return [];
  const all = [...(await leaveOf(prisma, null, v.today)).values()].flatMap((l) => ended(l, v.today));
  const mine = new Set(await managed(v, [...new Set(all.map((x) => x.employeeId))]));
  return all.filter((x) => mine.has(x.employeeId));
}

/** `instead`: HR's own number of days to carry, by "person type year". Confirming again finds nothing left to do (AC-A5). How many people it was for. */
export async function confirmYear(v: Viewer, ids: string[] | null, instead: Record<string, number>): Promise<number> {
  const list = [...new Set((await yearEnd(v)).map((x) => x.employeeId))].filter((id) => !ids || ids.includes(id));
  let people = 0;
  for (let i = 0; i < list.length; i += 25) {
    people += await leaveWrite(list.slice(i, i + 25), async (tx) => {
      let n = 0;
      for (const [id, l] of await leaveOf(tx, list.slice(i, i + 25), v.today)) {
        const done: YearEnd[] = [];
        // The oldest year first: what it carries is part of the next.
        for (let [x] = ended(l, v.today); x && done.length < 200; [x] = ended(l, v.today)) {
          const own = instead[`${id} ${x.typeId} ${x.year}`];
          let rows = project(l.person, l.entries, v.today).filter((e) => e.made === "confirm" && e.typeId === x.typeId && (e.year === x.year || (e.kind === "CARRIED" && e.year === e.on && e.on === addDays(x.to, 1))));
          if (own !== undefined) {
            const whole = rows.filter((e) => e.lapsesOn === null && e.year === x.year).reduce((a, e) => a - e.amount, 0);
            if (!Number.isInteger(own) || own < 0 || own > whole) throw new Refused(`${x.name}: that is more than the ${whole / 100} days left, or not a number of days.`);
            const at = { typeId: x.typeId, lapsesOn: null, key: null }, rest = ruleOn(policyOn(l.person, x.to), x.typeId, x.to)?.rest === "ENCASH" ? "ENCASH" as const : "LAPSED" as const;
            rows = [...rows.filter((e) => e.lapsesOn !== null), ...[
              { ...at, year: x.year, amount: -own, kind: "CARRIED" as const, on: x.to }, { ...at, year: addDays(x.to, 1), amount: own, kind: "CARRIED" as const, on: addDays(x.to, 1) },
              { ...at, year: x.year, amount: own - whole, kind: rest, on: x.to },
            ].filter((e) => e.amount)];
          }
          await writeEntries(tx, id, rows, { createdById: v.userId, note: own === undefined ? null : `HR carried ${own / 100} days` });
          l.entries.push(...rows.map(({ made: _, ...e }) => e));
          done.push(x);
        }
        if (!done.length) continue;
        n++;
        await tx.auditLog.create({ data: { actorId: v.userId, action: "leave.year", entity: "employee", entityId: id, meta: { until: showDay(done.at(-1)!.to), rows: done.map(({ typeId, year, carry, encash, lapse }) => ({ typeId, year, carry, encash, lapse, own: instead[`${id} ${typeId} ${year}`] ?? null })) } } });
      }
      return n;
    });
  }
  return people;
}
