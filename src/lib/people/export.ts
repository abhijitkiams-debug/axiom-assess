/**
 * Everything we hold about employees as one workbook, which the importer reads back (hrms-foundation FR-B24).
 * Logged before it is handed over. Only for whoever may see everyone in full.
 */
import { attendanceSheet } from "../attendance/views";
import { prisma } from "../db";
import { allAssetSheets } from "../desks/assets";
import { exitSheet } from "../exit/numbers";
import { writeBook } from "../sheets";
import type { Viewer } from "./access";
import { Refused, type Actor } from "./changes";
import { FIELDS, STATUS_LABEL, toDay, TYPE_LABEL, type Field, type Status } from "./fields";
import { EARLIER_KEYS, OWN, STRUCTURE_HEAD } from "./import";
import { KEY_LABEL, PRIVATE_KEYS, type Key } from "./import-read";

const PEOPLE_KEYS: Key[] = ["number", "name", "workEmail", "joinedOn", "noticeFrom", "lastDay", "leavingReason", "status", "knownFrom", ...FIELDS, ...PRIVATE_KEYS];
const HISTORY_KEYS: Key[] = ["number", "startsOn", ...FIELDS, "reason"];
const text = (x: string | Date | null | undefined) => (x instanceof Date ? toDay(x) : x ?? "");

export async function exportPeople(v: Viewer, actor: Actor): Promise<{ body: Buffer; people: number }> {
  if (v.scope !== "all") throw new Refused("Only someone who may see every employee can export them all.");
  // One moment for all of it, so a change saved meanwhile is in every sheet or in none.
  const [items, people, now] = await prisma.$transaction([
    prisma.orgItem.findMany({ orderBy: [{ kind: "asc" }, { name: "asc" }], include: { parent: { select: { name: true } } } }),
    prisma.employee.findMany({
      orderBy: { number: "asc" },
      include: { periods: { orderBy: { joinedOn: "asc" } }, private: true, changes: { where: { current: true }, orderBy: [{ startsOn: "asc" }, { field: "asc" }] } },
    }),
    prisma.$queryRaw<{ id: string; status: Status }[]>`SELECT "id", "status" FROM employees_as_of(${v.today}::date)`,
    prisma.auditLog.create({ data: { actorId: actor.id, action: "employee.export", entity: "employee", meta: { scope: "all" } } }),
  ], { isolationLevel: "RepeatableRead" });
  const [names, numbers, statuses] = [new Map(items.map((i) => [i.id, i.name])), new Map(people.map((p) => [p.id, p.number])), new Map(now.map((p) => [p.id, p.status]))];
  type Change = (typeof people)[number]["changes"][number];
  const value = (c: Change | undefined) => (!c ? "" : c.itemId ? names.get(c.itemId)! : c.managerId ? numbers.get(c.managerId)! : c.employmentType ? TYPE_LABEL[c.employmentType] : "");
  const sheet = (name: string, keys: Key[], rows: Partial<Record<Key, string>>[]) => ({ name, columns: keys.map((k) => KEY_LABEL[k]), rows: rows.map((r) => keys.map((k) => r[k] ?? "")) });

  const body = await writeBook([
    sheet(OWN.people, PEOPLE_KEYS, people.map((p) => {
      const last = p.periods[p.periods.length - 1];
      const day = last.joinedOn > new Date(v.today) ? last.joinedOn : new Date(v.today);
      return {
        number: p.number, name: p.name, workEmail: text(p.workEmail), joinedOn: text(last.joinedOn), noticeFrom: text(last.noticeFrom), lastDay: text(last.lastDay), leavingReason: text(last.reason),
        status: STATUS_LABEL[statuses.get(p.id)!], knownFrom: text(p.knownFrom),
        ...Object.fromEntries(FIELDS.map((f: Field) => [f, value(p.changes.findLast((c) => c.field === f && c.startsOn <= day))])),
        ...Object.fromEntries(PRIVATE_KEYS.map((k) => [k, text(p.private?.[k])])),
      };
    })),
    sheet(OWN.earlier, EARLIER_KEYS, people.flatMap((p) => p.periods.slice(0, -1).map((x) => ({ number: p.number, joinedOn: text(x.joinedOn), noticeFrom: text(x.noticeFrom), lastDay: text(x.lastDay), leavingReason: text(x.reason) })))),
    // One row for everything that changed for the same reason on the same day.
    sheet(OWN.history, HISTORY_KEYS, people.flatMap((p) => [...Map.groupBy(p.changes, (c) => `${toDay(c.startsOn)} ${c.reason}`).values()].map((same) => ({
      number: p.number, startsOn: text(same[0].startsOn), reason: same[0].reason, ...Object.fromEntries(same.map((c) => [c.field, value(c) || "None"])),
    })))),
    { name: OWN.structure, columns: STRUCTURE_HEAD, rows: items.map((i) => [KEY_LABEL[i.kind], i.name, text(i.code), text(i.parent?.name), text(i.retiredOn)]) },
    await exitSheet(v), await attendanceSheet(), ...(await allAssetSheets(v)), // for the company's own use; the importer leaves them out. Leave, policies and questions have their own downloads, or the file would grow too big to read back.
  ]);
  return { body, people: people.length };
}
