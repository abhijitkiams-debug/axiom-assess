/** What the leave pages and downloads show (FR-A7, FR-A16). HR's lists hold only people the viewer may see in full. */
import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { companyZone, PAGE, peopleWhere, type Viewer } from "../people/access";
import { Refused } from "../people/changes";
import { addDays, toDay, todayIn, type Day } from "../people/fields";
import { OURS } from "../people/ours";
import { writeBook } from "../sheets";
import { balanceOn, leaveYears, policyOn, project, ruleOn, yearOf, type Entry, type EntryKind } from "./balance";
import { leaveOf } from "./entries";
import { AHEAD } from "./requests";
import { dayCount, KIND_LABEL, STATE_LABEL, type State } from "./show";

export type Row = Entry & { note: string | null };
export type LeaveType = {
  id: string; name: string; paid: boolean; private: boolean; canAsk: boolean; halfDays: boolean; left: number | null; booked: number; rows: Row[];
  about: string[]; // what the policy says, in words
};

/** One person's leave as it is on a day, today or later. The caller has checked who asks. */
export async function leaveFor(id: string, today: Day, on: Day = today) {
  const [l, types, notes, requests] = await Promise.all([
    leaveOf(prisma, [id], today).then((m) => m.get(id)!),
    prisma.leaveType.findMany({ orderBy: [{ position: "asc" }, { name: "asc" }] }),
    prisma.leaveEntry.findMany({ where: { employeeId: id, note: { not: null } }, select: { typeId: true, on: true, amount: true, kind: true, note: true } }),
    prisma.leaveRequest.findMany({
      where: { employeeId: id }, orderBy: [{ fromDay: "desc" }, { createdAt: "desc" }], take: 100,
      include: { type: { select: { name: true } }, rule: { select: { documentAfter: true } }, days: { select: { typeId: true } }, files: { select: { id: true, name: true } } },
    }),
  ]);
  const p = l.person, policy = policyOn(p, on), left = balanceOn(p, l.entries, on), year = yearOf(leaveYears(p, on), on);
  const said = new Map(notes.map((n) => [`${n.typeId} ${toDay(n.on)} ${n.kind} ${n.amount}`, n.note]));
  const all = project(p, l.entries, on).filter((e) => e.year === year?.from && e.on <= on);
  const rules = policy ? await prisma.leaveRule.findMany({ where: { id: { in: types.flatMap((t) => ruleOn(policy, t.id, on)?.id ?? []) } } }) : [];
  const shown = types.flatMap((t): LeaveType[] => {
    const r = rules.find((x) => x.typeId === t.id), rows = all.filter((e) => e.typeId === t.id).map((e) => ({ ...e, note: said.get(`${e.typeId} ${e.on} ${e.kind} ${e.amount}`) ?? null }));
    if (!r && !rows.length) return [];
    // What only HR gives is shown once there is some.
    if (r && !r.canAsk && !rows.length) return [];
    const kept = r?.give !== "NONE" || rows.length > 0;
    return [{
      id: t.id, name: t.name, paid: t.paid, private: t.private, canAsk: r?.canAsk ?? false, halfDays: r?.halfDays ?? false, rows, left: kept ? left.get(t.id) ?? 0 : null,
      booked: 0 - l.entries.filter((e) => e.typeId === t.id && e.on > on && (e.kind === "TAKEN" || e.kind === "RETURNED")).reduce((n, e) => n + e.amount, 0),
      about: !r ? [] : [
        ...(r.mostAtOnce ? [`At most ${dayCount(r.mostAtOnce)} in one go.`] : []), ...(r.noticeDays ? [`Ask ${dayCount(r.noticeDays)} before.`] : []),
        ...(r.documentAfter !== null ? [`A document is needed for more than ${dayCount(r.documentAfter)}.`] : []), ...(r.countsOff ? ["Days off inside it count."] : []),
      ],
    }];
  });
  return {
    person: { id, name: p.name, number: p.number }, policyId: policy?.id ?? null, year, types: shown,
    requests: requests.map((r) => ({
      id: r.id, type: r.type.name, fromDay: toDay(r.fromDay), toDay: toDay(r.toDay), fromHalf: r.fromHalf, toHalf: r.toHalf, days: r.days.length / 2, unpaid: r.days.filter((d) => d.typeId !== r.typeId).length / 2, note: r.note, answer: r.answer,
      state: r.state as State, cancelFrom: r.cancelFrom && toDay(r.cancelFrom), recounted: r.recountedAt !== null, files: r.files, needsDocument: r.rule?.documentAfter != null && r.days.length / 2 > r.rule.documentAfter && !r.files.length,
    })),
  };
}
export type PersonLeave = Awaited<ReturnType<typeof leaveFor>>;

/** The holidays where someone works, from today to the end of next year, and which optional ones they took. */
export async function holidaysFor(v: Viewer) {
  if (!v.employeeId) return { most: 0, rows: [] };
  const p = (await leaveOf(prisma, [v.employeeId], v.today)).get(v.employeeId)!.person, place = p.at(v.today).LOCATION, policy = policyOn(p, v.today);
  if (!place) return { most: 0, rows: [] };
  const [rows, rule] = await Promise.all([
    prisma.holiday.findMany({ where: { locationId: place, day: { gte: new Date(v.today), lte: new Date(`${Number(v.today.slice(0, 4)) + 1}-12-31`) } }, orderBy: { day: "asc" }, include: { picks: { where: { employeeId: v.employeeId } } } }),
    policy && prisma.leavePolicy.findUnique({ where: { id: policy.id }, select: { optionalHolidays: true } }),
  ]);
  return { most: rule?.optionalHolidays ?? 0, rows: rows.map((h) => ({ id: h.id, day: toDay(h.day), name: h.name, optional: h.optional, picked: h.picks.length > 0, open: toDay(h.day) > v.today })) };
}

/* ------------------------------ HR's lists ------------------------------ */

type Who = { id: string; number: string; name: string };
/** Everyone the viewer may see in full on this search, those who left too. `current`: only our own people who work here. */
const mine = (v: Viewer, q: string, current = false) => {
  const like = `%${q.trim().replace(/[\\%_]/g, "\\$&")}%`;
  return prisma.$queryRaw<Who[]>`SELECT t."id", t."number", t."name" FROM employees_as_of(${v.today}::date) t WHERE ${peopleWhere(v, "full")} AND (t."name" ILIKE ${like} OR t."number" ILIKE ${like}) AND (NOT ${current} OR (t."status" IN ('active', 'notice') AND ${OURS})) ORDER BY t."name", t."id"`;
};

export type LeaveQuery = { from: Day; to: Day; q: string; state?: State; page: number | null };
export async function leaveList(v: Viewer, x: LeaveQuery) {
  const people = new Map((v.scope ? await mine(v, x.q) : []).map((p) => [p.id, p]));
  const where: Prisma.LeaveRequestWhereInput = { employeeId: { in: [...people.keys()] }, fromDay: { lte: new Date(x.to) }, toDay: { gte: new Date(x.from) }, ...(x.state && { state: x.state }) };
  const [zone, total, rows] = await Promise.all([
    companyZone(),
    prisma.leaveRequest.count({ where }),
    prisma.leaveRequest.findMany({ where, orderBy: [{ fromDay: "desc" }, { id: "asc" }], ...(x.page && { take: PAGE, skip: (x.page - 1) * PAGE }), include: { type: { select: { name: true, paid: true } }, days: { select: { typeId: true } } } }),
  ]);
  return {
    total,
    rows: rows.map((r) => ({ ...people.get(r.employeeId)!, requestId: r.id, type: r.type.name, paid: r.type.paid, fromDay: toDay(r.fromDay), toDay: toDay(r.toDay), fromHalf: r.fromHalf, toHalf: r.toHalf, days: r.days.length / 2, unpaid: r.type.paid ? r.days.filter((d) => d.typeId !== r.typeId).length / 2 : r.days.length / 2, state: r.state as State, note: r.note, answer: r.answer, askedOn: todayIn(zone, r.createdAt) })),
  };
}

export async function balancesList(v: Viewer, on: Day, q: string, page: number | null) {
  const people = v.scope ? await mine(v, q, true) : [];
  const some = page ? people.slice((page - 1) * PAGE, page * PAGE) : people;
  const [leave, types] = await Promise.all([leaveOf(prisma, some.map((p) => p.id), v.today), prisma.leaveType.findMany({ where: { rules: { some: { give: { not: "NONE" } } } }, orderBy: [{ position: "asc" }, { name: "asc" }], select: { id: true, name: true } })]);
  return {
    total: people.length, types,
    rows: some.map((p) => { const l = leave.get(p.id)!; return { ...p, policy: policyOn(l.person, on) !== null, left: Object.fromEntries(balanceOn(l.person, l.entries, on)) as Record<string, number> }; }),
  };
}

/** entries: all that makes up every balance today, so a company can take it all along (FR-B24). A year end HR hasn't confirmed is marked. */
export const DOWNLOADS = ["leave", "waiting", "balances", "entries"] as const;
export type Download = (typeof DOWNLOADS)[number];
/** A list as a spreadsheet, logged before it is handed over. Balances are those at the end of `to`. */
export async function leaveBook(v: Viewer, what: Download, { from, to }: { from: Day; to: Day }): Promise<Buffer> {
  if (what === "balances" && to > addDays(v.today, AHEAD)) throw new Refused("Choose a day within two years.");
  await prisma.auditLog.create({ data: { actorId: v.userId, action: "leave.export", entity: "leave", meta: { what, from, to } } });
  if (what === "balances") {
    const { types, rows } = await balancesList(v, to, "", null);
    return writeBook([{ name: `Balances ${to}`, columns: ["Employee number", "Name", ...types.map((t) => t.name)], rows: rows.map((r) => [r.number, r.name, ...types.map((t) => (r.policy || r.left[t.id] ? (r.left[t.id] ?? 0) / 100 : ""))]) }]);
  }
  if (what === "entries") {
    const people = new Map((v.scope ? await mine(v, "") : []).map((p) => [p.id, p]));
    const [rows, leave, types] = await Promise.all([
      prisma.leaveEntry.findMany({ where: { employeeId: { in: [...people.keys()] }, on: { gte: new Date(from), lte: new Date(to) } }, orderBy: [{ employeeId: "asc" }, { on: "asc" }, { createdAt: "asc" }] }),
      leaveOf(prisma, [...people.keys()], v.today), prisma.leaveType.findMany({ select: { id: true, name: true } }),
    ]);
    const kind = new Map(types.map((t) => [t.id, t.name]));
    const open = [...leave].flatMap(([employeeId, l]) => project(l.person, l.entries, v.today).filter((e) => e.made === "confirm" && e.on >= from && e.on <= to).map((e) => ({ ...e, employeeId, note: null })));
    return writeBook([{
      name: "Entries", columns: ["Employee number", "Name", "Kind of leave", "What", "Days", "Counts from", "Leave year from", "Lapses after", "Note", "State"],
      rows: [...rows.map((e) => ({ ...e, kind: e.kind as EntryKind, on: toDay(e.on), year: toDay(e.year), lapsesOn: e.lapsesOn && toDay(e.lapsesOn), made: undefined })), ...open].map((e) => {
        const p = people.get(e.employeeId)!;
        return [p.number, p.name, kind.get(e.typeId)!, KIND_LABEL[e.kind], e.amount / 100, e.on, e.year, e.lapsesOn ?? "", e.note ?? "", e.made ? "To be confirmed" : ""];
      }),
    }]);
  }
  const { rows } = await leaveList(v, { from, to, q: "", page: null, ...(what === "waiting" && { state: "WAITING" }) });
  return writeBook([{
    name: "Leave", columns: ["Employee number", "Name", "Kind", "From", "To", "Days", "Of these unpaid", "State", "Asked on", "Note", "Answer"],
    rows: rows.map((r) => [r.number, r.name, r.type, r.fromDay, r.toDay, r.days, r.unpaid, STATE_LABEL[r.state], r.askedOn, r.note ?? "", r.answer ?? ""]),
  }]);
}