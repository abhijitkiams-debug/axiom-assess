/**
 * Someone's own time (time-and-exit, DESIGN section 4): which pattern, holidays and leave policy are theirs on any date, worked out from
 * their dated record. Patterns and policies are ordered lists, each tied to a group; the first that fits on the day wins.
 * Reads only. Setting them up is setup.ts.
 */
import { prisma } from "../db";
import type { Rule as AttendanceRule, RuleWay } from "../attendance/day";
import type { Give, Person, Policy } from "../leave/balance";
import type { Tx } from "../people/changes";
import { addDays, onDay, toDay, type Day, type Field, type Past } from "../people/fields";
import { readRules, RULES, type Rules } from "../people/groups";
import { calendar, eachDay, OFFICE_WEEK, workOn, type DayKind, type Pattern } from "./calendar";

export type Db = Tx | typeof prisma;
type At = Partial<Record<Field, string | null>>;

export type Timeline = Person & {
  id: string; number: string; name: string;
  at: (day: Day) => At; // where they worked
  patternOn: (day: Day) => Pattern;
  holidayOn: (day: Day) => string | undefined;
  days: (from: Day, to: Day) => DayKind[];
  here: (day: Day) => boolean; // works here then, now or the time before
  ours: (day: Day) => boolean; // false: on an agency's payroll then, so no leave policy, attendance or company policy (people/ours.ts)
  marksBy: (day: Day) => AttendanceRule | null; // null: doesn't mark attendance
  theirsSince: (x: Whose & { past: Past<Whose> }, day: Day) => Day | null; // since when without a break, this time here. null: not theirs that day
};
/** Who something is for: a group, or everyone. Retired: nobody. */
export type Whose = { groupId: string | null; retired: boolean };

/** Is someone who works there in the group? The same rule as membersOf in people/groups.ts; a test holds them to each other. */
export const fits = (rules: Rules, at: At, above: (department: string) => string[]) =>
  RULES.every((k) => {
    const ids = rules[k], mine = at[k];
    if (!ids) return true;
    if (!mine) return false;
    return k === "DEPARTMENT" ? above(mine).some((d) => ids.includes(d)) : ids.includes(mine);
  });

/** The company's lists, in their order. */
async function lists(db: Db) {
  const [groups, patterns, policies, holidays, departments, attendance, shifts] = await Promise.all([
    db.peopleGroup.findMany({ select: { id: true, rules: true, past: true } }),
    db.workPattern.findMany({ where: { OR: [{ groupId: { not: null } }, { forAll: true }, { people: { some: {} } }] }, orderBy: [{ forAll: "asc" }, { position: "asc" }, { id: "asc" }] }),
    db.leavePolicy.findMany({ where: { startsOn: { not: null } }, orderBy: [{ position: "asc" }, { id: "asc" }], include: { rules: true } }),
    db.holiday.findMany({ select: { id: true, locationId: true, day: true, name: true, optional: true } }),
    db.orgItem.findMany({ where: { kind: "DEPARTMENT" }, select: { id: true, parentId: true, past: true } }),
    db.attendanceRule.findMany({ orderBy: [{ position: "asc" }, { id: "asc" }], include: { shift: true } }),
    db.shift.findMany(),
  ]);
  type Place = { parentId: string | null };
  const place = new Map(departments.map((d) => [d.id, { parentId: d.parentId, past: d.past as Past<Place> }]));
  /** The department and those it sits in: today, or on a day. */
  const above = (id: string, day?: Day) => {
    const line = [id], over = (d: string) => { const p = place.get(d); return p && (day ? onDay<Place>(p, p.past, day) : p).parentId; };
    for (let up = over(id); up && !line.includes(up); up = over(up)) line.push(up);
    return line;
  };
  const places = new Map<string, Map<Day, { id: string; name: string; optional: boolean }>>();
  for (const h of holidays) {
    if (!places.has(h.locationId)) places.set(h.locationId, new Map());
    places.get(h.locationId)!.set(toDay(h.day), h);
  }
  return {
    rules: new Map(groups.map((g) => [g.id, readRules(g.rules)])), above, places,
    groups: new Map(groups.map((g) => [g.id, { rules: readRules(g.rules), past: g.past as Past<{ rules: Rules }> }])), moved: [...place.values()].flatMap((p) => p.past.map((x) => x.until)), shifts: new Map(shifts.map((s) => [s.id, s])),
    attendance: attendance.map((a) => ({ groupId: a.groupId, startsOn: toDay(a.startsOn), endsOn: a.endsOn && toDay(a.endsOn), is: { id: a.id, way: a.way as RuleWay, shift: a.shift } })),
    patterns: patterns.map((p) => ({ id: p.id, groupId: p.groupId, forAll: p.forAll, startsOn: toDay(p.startsOn), days: p.days })),
    policies: policies.map((p) => ({
      id: p.id, groupId: p.groupId, yearMonth: p.yearMonth, startsOn: toDay(p.startsOn!), endsOn: p.endsOn && toDay(p.endsOn),
      rules: p.rules.map((r) => ({ ...r, give: r.give as Give, rest: r.rest as "LAPSE" | "ENCASH", startsOn: toDay(r.startsOn) })),
    })),
  };
}

const ROSTERS_BACK = 400; // days

/**
 * These people's timelines, or everyone's. `instead` answers "what if this group had other rules". `rostersFrom`: the first day whose roster
 * matters to the caller; by default the last 400 days, or all of them when a policy gives leave by days worked.
 */
export async function timelines(db: Db, ids: string[] | null, today: Day, { instead, rostersFrom }: { instead?: { groupId: string; rules: Rules }; rostersFrom?: Day } = {}) {
  const who = ids && { employeeId: { in: ids } };
  const [l, people, changes, own, picks] = await Promise.all([
    lists(db),
    db.employee.findMany({ where: ids ? { id: { in: ids } } : {}, orderBy: [{ name: "asc" }, { id: "asc" }], select: { id: true, number: true, name: true, periods: { orderBy: { joinedOn: "asc" }, select: { joinedOn: true, lastDay: true, employerId: true } } } }),
    db.employmentChange.findMany({ where: { ...who, current: true, field: { in: [...RULES] } }, orderBy: { startsOn: "asc" }, select: { employeeId: true, field: true, itemId: true, employmentType: true, startsOn: true } }),
    db.patternFor.findMany({ where: { ...who }, orderBy: { startsOn: "asc" }, select: { employeeId: true, patternId: true, startsOn: true } }),
    db.holidayPick.findMany({ where: { ...who }, select: { employeeId: true, holidayId: true } }),
  ]);
  if (instead) l.rules.set(instead.groupId, instead.rules);
  // Unpaid days don't count as worked. Read only when a policy gives leave by days worked.
  const byWorked = l.policies.some((p) => p.rules.some((r) => r.give === "WORKED")), since = rostersFrom ?? (byWorked ? null : addDays(today, -ROSTERS_BACK));
  const [unpaid, roster] = await Promise.all([
    byWorked ? db.leaveDay.findMany({ where: { ...who, type: { paid: false } }, select: { employeeId: true, day: true } }) : [],
    db.rosterDay.findMany({ where: { ...who, publishedAt: { not: null }, ...(since && { day: { gte: new Date(since) } }) }, select: { employeeId: true, day: true, work: true, shiftId: true } }),
  ]);
  const of = <T extends { employeeId: string }>(rows: T[]) => Map.groupBy(rows, (r) => r.employeeId);
  const [changesOf, ownOf, picksOf, unpaidOf, rosterOf] = [of(changes), of(own), of(picks), of(unpaid), of(roster)];

  const one = (p: (typeof people)[number]): [string, Timeline] => {
    const n = Math.max(0, p.periods.findLastIndex((x) => toDay(x.joinedOn) <= today));
    const { joinedOn, lastDay } = p.periods[n];
    const [joined, first] = [toDay(joinedOn), toDay(p.periods[0].joinedOn)];
    const ours = (day: Day) => (p.periods.findLast((x) => toDay(x.joinedOn) <= day) ?? p.periods[0]).employerId === null;
    const moves = Map.groupBy((changesOf.get(p.id) ?? []).map((c) => ({ field: c.field as Field, value: c.itemId ?? c.employmentType, from: toDay(c.startsOn) })), (c) => c.field);
    // Before they first joined, what they have on that day: as employees_as_of() does.
    const at = (day: Day): At => Object.fromEntries([...moves].map(([field, rows]) => [field, rows.findLast((r) => r.from <= (day > first ? day : first))?.value ?? null]));
    const inGroup = (groupId: string, day: Day) => fits(l.rules.get(groupId)!, at(day), l.above);

    // Everything that decides changes only on these days, so each stretch is worked out once.
    const mine = (ownOf.get(p.id) ?? []).map((o) => ({ patternId: o.patternId, from: toDay(o.startsOn) }));
    const turns = [...new Set([...moves.values()].flat().map((m) => m.from))];
    const stretch = <T>(more: Day[], pick: (day: Day) => T, start: Day) => {
      const from = [...new Set([start, ...turns, ...more])].filter((d) => d >= start).sort();
      return from.map((d) => ({ from: d, is: pick(d) }));
    };
    const patterns = stretch(mine.map((m) => m.from), (day): Pattern => {
      const named = mine.findLast((m) => m.from <= day)?.patternId;
      return l.patterns.find((x) => (named ? x.id === named : x.forAll || (x.groupId !== null && inGroup(x.groupId, day)))) ?? OFFICE_WEEK;
    }, first);
    const policies = stretch(l.policies.flatMap((x) => [x.startsOn, ...(x.endsOn ? [addDays(x.endsOn, 1)] : [])]), (day): Policy | null => {
      if (!ours(day)) return null;
      const type = at(day).EMPLOYMENT_TYPE;
      return l.policies.find((x) => x.startsOn <= day && (!x.endsOn || day <= x.endsOn) && (x.groupId ? inGroup(x.groupId, day) : !!type && type !== "CONTRACTOR")) ?? null;
    }, joined);

    const marks = stretch(l.attendance.flatMap((x) => [x.startsOn, ...(x.endsOn ? [addDays(x.endsOn, 1)] : [])]), (day) =>
      l.attendance.find((x) => x.startsOn <= day && (!x.endsOn || day <= x.endsOn) && inGroup(x.groupId, day))?.is ?? null, first);

    const patternOn = (day: Day) => (patterns.findLast((x) => x.from <= day) ?? patterns[0]).is;
    const picked = new Set((picksOf.get(p.id) ?? []).map((x) => x.holidayId));
    const places = stretch([], (day) => l.places.get(at(day).LOCATION ?? ""), first);
    const holidayOn = (day: Day) => {
      const h = (places.findLast((x) => x.from <= day) ?? places[0]).is?.get(day);
      return h && (!h.optional || picked.has(h.id)) ? h.name : undefined;
    };
    const off = Map.groupBy(unpaidOf.get(p.id) ?? [], (x) => toDay(x.day));
    const rostered = new Map((rosterOf.get(p.id) ?? []).map((r) => [toDay(r.day), r]));
    const known = new Map<string, number>();
    return [p.id, {
      id: p.id, number: p.number, name: p.name, joinedOn: joined, lastDay: lastDay && toDay(lastDay), spell: n + 1, at, patternOn, holidayOn, ours,
      spans: policies.filter((x, i) => x.is !== policies[i - 1]?.is).map((x) => ({ from: x.from, policy: x.is })),
      days: (from, to) => calendar(patternOn, holidayOn, from, to, (day) => rostered.get(day)?.work),
      here: (day) => p.periods.some((x) => toDay(x.joinedOn) <= day && (!x.lastDay || toDay(x.lastDay) >= day)),
      marksBy: (day) => {
        const rule = (ours(day) && marks.findLast((x) => x.from <= day)?.is) || null, shift = l.shifts.get(rostered.get(day)?.shiftId ?? "");
        return rule && shift ? { ...rule, shift } : rule;
      },
      theirsSince: (x, day) => {
        if (day < joined || (lastDay && day > toDay(lastDay)) || !ours(day)) return null;
        if (x.groupId === null && !x.past.length) return x.retired ? null : joined; // most policies: for everyone, always
        const theirs = (d: Day) => {
          const { groupId, retired } = onDay<Whose>(x, x.past, d), group = l.groups.get(groupId ?? "");
          if (retired || groupId === null) return !retired;
          return !!group && fits(onDay<{ rules: Rules }>(group, group.past, d).rules, at(d), (id) => l.above(id, d)); // a group that was deleted since holds nobody
        };
        const groups = [x, ...x.past].flatMap((w) => l.groups.get(w.groupId ?? "")?.past ?? []);
        const from = [joined, ...[...turns, ...l.moved, ...[...x.past, ...groups].map((w) => w.until)].filter((d) => d > joined && d <= day)].sort();
        return from[from.findLastIndex((d) => !theirs(d)) + 1] ?? null;
      },
      worked: (from, to) => {
        const [a, key] = [from > joined ? from : joined, `${from} ${to}`];
        if (!known.has(key)) known.set(key, eachDay(a, to).reduce((sum, d) => sum + (holidayOn(d) === undefined ? Math.max(0, (rostered.get(d)?.work ?? workOn(patternOn(d), d)) - (off.get(d)?.length ?? 0)) : 0), 0));
        return known.get(key)!;
      },
    }];
  };
  return { people: new Map(people.filter((p) => p.periods.length).map(one)), above: l.above };
}
