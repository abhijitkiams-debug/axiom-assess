/**
 * Desks (run-the-day D5, FR-B1, FR-B2; ADR-011): a named team that looks after kinds of item, and nothing else of anyone. deskFor is the one
 * place that decides who may work at one. A member counts only while they work here and can sign in, worked out each time and kept nowhere.
 */
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { isId } from "../access";
import { prisma } from "../db";
import { exitSetup } from "../exit/setup";
import { joiningSetup } from "../offers/setup";
import type { Viewer } from "../people/access";
import { peopleWrite, Refused, type Tx } from "../people/changes";
import { hasLeft } from "../people/fields";
import { isSensitive } from "../people/import-read";
import { named } from "../time/setup";

export type Detail = { id: string; name: string };
const DESK = { id: true, name: true, locationId: true, lettersWait: true } satisfies Prisma.DeskSelect;
export type Desk = Prisma.DeskGetPayload<{ select: typeof DESK }>;
export const MAX_DETAILS = 8;

const gone = () => new Refused("That desk was not found. Reload the page.");
export const log = (tx: Tx, v: Viewer, what: string, deskId: string, meta: Prisma.InputJsonObject = {}) =>
  tx.auditLog.create({ data: { actorId: v.userId, action: `desk.${what}`, entity: "desk", entityId: deskId, meta } });

/** Company Admin and HR for everyone set desks up, and may do anything with any desk's items (BR-2). */
export const maySetUp = (v: Viewer) => v.scope === "all";
export const change = async <T>(v: Viewer, fn: (tx: Tx) => Promise<T>): Promise<T> => { if (!maySetUp(v)) throw gone(); return peopleWrite(fn); };

/** What the viewer may do at a desk; null when it isn't there for them. `items`: give, take back and settle its items. */
export async function deskFor(v: Viewer, deskId: string): Promise<{ desk: Desk; lead: boolean; member: boolean; items: boolean } | null> {
  if (!isId(deskId)) return null;
  const x = await prisma.desk.findUnique({ where: { id: deskId }, select: { ...DESK, members: { where: { employeeId: v.employeeId ?? "" }, select: { lead: true } } } });
  if (!x) return null;
  const { members, ...desk } = x, me = v.employed ? members[0] : undefined;
  return me || maySetUp(v) ? { desk, lead: !!me?.lead, member: !!me, items: true } : null;
}
/** The desks the viewer is on. */
export const desksOf = async (v: Viewer): Promise<Desk[]> =>
  v.employed ? prisma.desk.findMany({ where: { members: { some: { employeeId: v.employeeId! } } }, orderBy: { name: "asc" }, select: DESK }) : [];

/** Every desk with its people and kinds, for whoever sets them up. */
export async function listDesks(v: Viewer) {
  if (!maySetUp(v)) return [];
  const [desks, members] = await Promise.all([
    prisma.desk.findMany({ orderBy: { name: "asc" }, select: { ...DESK, location: { select: { name: true } }, kinds: { orderBy: { name: "asc" }, select: { id: true, name: true, details: true, _count: { select: { assets: true } } } },
      helpKinds: { orderBy: [{ offered: "desc" }, { name: "asc" }], select: { id: true, name: true, days: true, firstId: true, private: true, offered: true, first: { select: { name: true } }, _count: { select: { questions: true } } } } } }),
    prisma.$queryRaw<{ deskId: string; employeeId: string; number: string; name: string; lead: boolean; counts: boolean }[]>`
      SELECT m."deskId", m."employeeId", t."number", t."name", m."lead", t."status" IN ('active', 'notice') AND COALESCE(u."active", false) AS counts
      FROM "DeskMember" m JOIN employees_as_of(${v.today}::date) t ON t."id" = m."employeeId" LEFT JOIN "User" u ON u."id" = t."userId" ORDER BY m."lead" DESC, t."name", t."id"`,
  ]);
  const at = Map.groupBy(members, (m) => m.deskId);
  return desks.map(({ location, kinds, helpKinds, ...d }) => ({
    ...d, location: location?.name ?? null, members: at.get(d.id) ?? [], kinds: kinds.map((k) => ({ id: k.id, name: k.name, details: k.details as Detail[], items: k._count.assets })),
    helpKinds: helpKinds.map(({ first, _count, ...k }) => ({ ...k, first: first?.name ?? null, questions: _count.questions })),
  }));
}

/** Desks and their kinds, by name, for the lists of tasks. */
export const deskChoices = () => prisma.desk.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, kinds: { orderBy: { name: "asc" }, select: { id: true, name: true } } } });

export type DeskChoice = Awaited<ReturnType<typeof deskChoices>>[number];
/** A task's desk, and the kind it asks for: "IT: Laptop". */
export function deskSaid(desks: DeskChoice[], t: { deskId?: string | null; kindId?: string | null }): string {
  const d = desks.find((x) => x.id === t.deskId), k = d?.kinds.find((x) => x.id === t.kindId);
  return d ? [d.name, k?.name].filter(Boolean).join(": ") : "A desk that is gone";
}

export const same = (name: string, id: string | null) => ({ name: { equals: name.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const }, ...(id && { id: { not: id } }) });

export const saveDesk = (v: Viewer, id: string | null, x: { name: string; locationId: string | null; lettersWait: boolean }): Promise<string> => change(v, async (tx) => {
  const name = named(x.name), was = id === null ? null : await tx.desk.findUnique({ where: { id }, select: DESK });
  if (id !== null && !was) throw gone();
  if (await tx.desk.findFirst({ where: same(name, id), select: { id: true } })) throw new Refused("There is already a desk with this name.");
  if (x.locationId && x.locationId !== was?.locationId && !(await tx.orgItem.count({ where: { id: x.locationId, kind: "LOCATION", retiredOn: null } }))) throw new Refused("Choose a location from the list.");
  const data = { name, locationId: x.locationId, lettersWait: x.lettersWait };
  const d = was ? await tx.desk.update({ where: { id: was.id }, data, select: { id: true } }) : await tx.desk.create({ data, select: { id: true } });
  await log(tx, v, "save", d.id, { from: was, to: data });
  return d.id;
});

/** Is a task asking this desk, or for this kind: in the lists everyone starts with, or on someone's checklist, done or not. */
async function asked(tx: Tx, what: { deskId: string } | { kindId: string }): Promise<boolean> {
  const lists = [...(await joiningSetup(tx)).tasks, ...(await exitSetup(tx)).tasks];
  if (lists.some((t) => ("kindId" in what ? t.kindId === what.kindId : t.deskId === what.deskId))) return true;
  return (await tx.joiningTask.count({ where: what })) + ("deskId" in what ? await tx.exitTask.count({ where: what }) : 0) > 0;
}
const IN_USE = "A joining or exit task asks for it, so it stays. Give that task to someone else first; if the task is done, just leave this as it is.";

export const removeDesk = (v: Viewer, id: string): Promise<void> => change(v, async (tx) => {
  const d = await tx.desk.findUnique({ where: { id }, select: { name: true, _count: { select: { kinds: true, helpKinds: true, helpEntries: true } } } });
  if (!d) throw gone();
  if (d._count.kinds) throw new Refused("This desk looks after kinds of item. Give those to another desk first.");
  if (d._count.helpKinds) throw new Refused("This desk has kinds of question. Remove those first. One that was asked before can go once its questions are deleted.");
  if (d._count.helpEntries) throw new Refused("Questions this desk had a part in are still kept, so it stays.");
  if (await asked(tx, { deskId: id })) throw new Refused(IN_USE);
  await tx.desk.delete({ where: { id }, select: { id: true } });
  await log(tx, v, "remove", id, { name: d.name });
});

/** Adds someone, or makes them the lead. The first one leads; a new lead takes over from the one before. */
export const putMember = (v: Viewer, deskId: string, employeeId: string, lead: boolean): Promise<void> => change(v, async (tx) => {
  if (!(await tx.desk.count({ where: { id: deskId } }))) throw gone();
  if (v.staff && v.selves.includes(employeeId)) throw new Refused("You can’t put yourself on a desk: its questions are private. Ask HR or a Company Admin.");
  const e = await tx.employee.findUnique({ where: { id: employeeId }, select: { periods: true } });
  if (!e || hasLeft(e.periods, v.today)) throw new Refused("Choose a person from the list.");
  const now = await tx.deskMember.findFirst({ where: { deskId, lead: true }, select: { employeeId: true } });
  const leads = lead || !now || now.employeeId === employeeId;
  if (leads) await tx.deskMember.updateMany({ where: { deskId, lead: true }, data: { lead: false } });
  await tx.deskMember.upsert({ where: { deskId_employeeId: { deskId, employeeId } }, create: { deskId, employeeId, lead: leads }, update: { lead: leads }, select: { id: true } });
  await log(tx, v, "member", deskId, { employeeId, lead: leads });
});
export const removeMember = (v: Viewer, deskId: string, employeeId: string): Promise<void> => change(v, async (tx) => {
  if (!(await tx.deskMember.deleteMany({ where: { deskId, employeeId } })).count) throw new Refused("They are not on this desk. Reload the page.");
  await tx.helpKind.updateMany({ where: { deskId, firstId: employeeId }, data: { firstId: null } });
  await log(tx, v, "member.remove", deskId, { employeeId });
});

/** `details`: each keeps its id when its name changes, so what items say under it stays. An empty name takes it off. */
export const saveKind = (v: Viewer, id: string | null, x: { deskId: string; name: string; details: { id: string | null; name: string }[] }): Promise<string> => change(v, async (tx) => {
  const name = named(x.name), was = id === null ? null : await tx.assetKind.findUnique({ where: { id }, select: { name: true, deskId: true, details: true } });
  if (id !== null && !was) throw new Refused("That kind was not found. Reload the page.");
  if (!isId(x.deskId) || !(await tx.desk.count({ where: { id: x.deskId } }))) throw gone();
  if (await tx.assetKind.findFirst({ where: same(name, id), select: { id: true } })) throw new Refused("There is already a kind with this name.");
  if (was && was.deskId !== x.deskId && (await asked(tx, { kindId: id! }))) throw new Refused("A joining task asks this desk for it, so it can’t move to another desk.");
  const old = new Set(((was?.details ?? []) as Detail[]).map((d) => d.id));
  const details = x.details.filter((d) => d.name.trim()).map((d): Detail => ({ id: d.id && old.has(d.id) ? d.id : randomUUID(), name: named(d.name) }));
  if (details.length > MAX_DETAILS) throw new Refused(`Keep it to up to ${MAX_DETAILS} details.`);
  if (new Set(details.map((d) => d.name.toLowerCase())).size < details.length) throw new Refused("The same detail is there twice.");
  if (details.some((d) => isSensitive(d.name))) throw new Refused("Axiom doesn’t keep pay, bank or ID numbers. Take that detail off.");
  const data = { name, deskId: x.deskId, details };
  const k = was ? await tx.assetKind.update({ where: { id: id! }, data, select: { id: true } }) : await tx.assetKind.create({ data, select: { id: true } });
  await log(tx, v, "kind", x.deskId, { kindId: k.id, from: was && { name: was.name, deskId: was.deskId }, to: { name, deskId: x.deskId } });
  return k.id;
});

export const removeKind = (v: Viewer, id: string): Promise<void> => change(v, async (tx) => {
  const k = await tx.assetKind.findUnique({ where: { id }, select: { name: true, deskId: true, _count: { select: { assets: true } } } });
  if (!k) throw new Refused("That kind was not found. Reload the page.");
  if (k._count.assets) throw new Refused("There are items of this kind, so it stays.");
  if (await asked(tx, { kindId: id })) throw new Refused(IN_USE);
  await tx.assetKind.delete({ where: { id }, select: { id: true } });
  await log(tx, v, "kind.remove", k.deskId, { kindId: id, name: k.name });
});
