/** What HR sets for field hiring: the lists, the required details and the days (FR-A2, D2). Who may is checked by the caller. */
import type { Prisma } from "@prisma/client";
import { isId } from "../access";
import { companyId, prisma } from "../db";
import { sameText } from "../groups";
import { Refused, peopleWrite, type Actor, type Tx } from "../people/changes";
import { isUniqueViolation } from "../students";
import { ALWAYS_REQUIRED, MAY_REQUIRE, type DetailKey } from "./details";
import { STAGE_KEY, WAITS, stageDays, type StageDays } from "./stage";

const STATES = ["Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal",
  "Andaman and Nicobar Islands", "Chandigarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Jammu and Kashmir", "Ladakh", "Lakshadweep", "Puducherry"];
export const MANDATE_KINDS = { FIELD: "Field officer", CALLING: "Calling agent" } as const;
export type MandateKind = keyof typeof MANDATE_KINDS;
export const LISTS = { STATE: "state", CITY: "city", LENDER: "lender", AGENCY: "agency" } as const;
export type ListKind = keyof typeof LISTS;
const ROLES_KEY = "field.roles", REQUIRED_KEY = "field.required";

const TO_BEGIN_WITH: DetailKey[] = ["state", "city", "birthDate", "education", "dra", "monthsAll", "monthsCollections"];

type Db = Tx | typeof prisma;
const saved = async (db: Db, key: string) => (await db.setting.findFirst({ where: { key } }))?.value;
const save = (tx: Tx, key: string, value: Prisma.InputJsonValue) => tx.setting.upsert({ where: { companyId_key: { companyId: companyId(), key } }, update: { value }, create: { key, value } });
const log = (tx: Tx, actor: Actor, action: string, entityId: string, meta: Prisma.InputJsonObject) => tx.auditLog.create({ data: { actorId: actor.id, action: `field.${action}`, entity: "field", entityId, meta } });

/** The job role, and with it the hiring plan, that mandates of this kind run on. */
export async function roleOf(kind: MandateKind, db: Db = prisma): Promise<string | null> {
  const id = ((await saved(db, ROLES_KEY)) as Partial<Record<MandateKind, string>> | undefined)?.[kind];
  return id && (await db.jobRole.count({ where: { id } })) ? id : null;
}

const KINDS = Object.keys(MANDATE_KINDS) as MandateKind[];
const isReady = async (db: Db = prisma) => (await Promise.all(KINDS.map((k) => roleOf(k, db)))).every(Boolean);
/** The states and the two roles, made the first time HR opens the lists or a new mandate (field-hiring-always-on FR-2). After that it leaves what HR changed alone; only a deleted role comes back, since no mandate opens without it. */
export async function readyField(actor: Actor): Promise<void> {
  if (await isReady()) return;
  await peopleWrite(async (tx) => {
    if (await isReady(tx)) return; // somebody else opened it first
    const roles = {} as Record<MandateKind, string>;
    for (const kind of KINDS) {
      const before = await roleOf(kind, tx);
      roles[kind] = before ?? (await tx.jobRole.findFirst({ where: { name: sameText(MANDATE_KINDS[kind]) }, select: { id: true } }))?.id ?? (await tx.jobRole.create({ data: { name: MANDATE_KINDS[kind] }, select: { id: true } })).id;
      if (!before && !(await tx.planRound.count({ where: { roleId: roles[kind] } })))
        await tx.planRound.createMany({ data: [1, 2].map((order) => ({ roleId: roles[kind], order, title: `Round ${order}`, kind: "INTERVIEW" as const, criteria: ["Communication", "Experience", "Fit for the role"], interviewerIds: [], proof: true })) });
    }
    await save(tx, ROLES_KEY, roles);
    if (!(await tx.fieldItem.count({ where: { kind: "STATE" } }))) await tx.fieldItem.createMany({ data: STATES.map((name) => ({ kind: "STATE", name })) });
    await log(tx, actor, "begin", "field", roles);
  });
}

/* Lists */

export type FieldListItem = { id: string; kind: ListKind; name: string; parentId: string | null; off: boolean };
export const fieldLists = async (db: Db = prisma): Promise<FieldListItem[]> =>
  (await db.fieldItem.findMany({ orderBy: [{ name: "asc" }, { id: "asc" }] })).map(({ id, kind, name, parentId, retiredOn }) => ({ id, kind: kind as ListKind, name, parentId, off: !!retiredOn }));

export const saveFieldItem = (actor: Actor, id: string | null, x: { kind: ListKind; name: string; parentId: string | null }): Promise<string> => peopleWrite((tx) => saveFieldItemIn(tx, actor, id, x));
/** Added, or its name changed. A city stays in its state. */
export async function saveFieldItemIn(tx: Tx, actor: Actor, id: string | null, x: { kind: ListKind; name: string; parentId: string | null }): Promise<string> {
  const name = x.name.trim().replace(/\s+/g, " ");
  if (typeof x.kind !== "string" || !Object.hasOwn(LISTS, x.kind)) throw new Refused("Choose a list.");
  if (!name || name.length > 80) throw new Refused("Enter a name of up to 80 characters.");
  if (x.kind === "CITY" && !(isId(x.parentId) && (await tx.fieldItem.count({ where: { id: x.parentId, kind: "STATE" } })))) throw new Refused("Choose the city's state.");
  try {
    if (id !== null) {
      if (!isId(id) || !(await tx.fieldItem.updateMany({ where: { id, kind: x.kind }, data: { name } })).count) throw new Refused("That entry was not found. Reload the page.");
    } else ({ id } = await tx.fieldItem.create({ data: { kind: x.kind, name, parentId: x.kind === "CITY" ? x.parentId : null }, select: { id: true } }));
  } catch (e) {
    if (isUniqueViolation(e)) throw new Refused(`“${name}” is already on the list. It may have been taken off: put it back instead.`);
    throw e;
  }
  await log(tx, actor, "item", id, { kind: x.kind, name });
  return id;
}

/** Off the list nobody can choose it. What has it keeps it. */
export const retireFieldItem = (actor: Actor, id: string, off: boolean): Promise<void> => peopleWrite(async (tx) => {
  if (!isId(id) || !(await tx.fieldItem.updateMany({ where: { id }, data: { retiredOn: off ? new Date(actor.today) : null } })).count) throw new Refused("That entry was not found. Reload the page.");
  await log(tx, actor, off ? "item.off" : "item.on", id, {});
});

/* Required details, and days */

export async function required(db: Db = prisma): Promise<DetailKey[]> {
  return [...ALWAYS_REQUIRED, ...(((await saved(db, REQUIRED_KEY)) as DetailKey[] | undefined) ?? TO_BEGIN_WITH)];
}
/** Whoever is in the rounds already stays there. */
export const setRequired = (actor: Actor, keys: string[]): Promise<void> => peopleWrite(async (tx) => {
  if (!keys.every((k) => Object.hasOwn(MAY_REQUIRE, k))) throw new Refused("Choose the details from the list.");
  const to = Object.keys(MAY_REQUIRE).filter((k) => keys.includes(k));
  await save(tx, REQUIRED_KEY, to);
  await log(tx, actor, "required", "field", { to });
});

/** Company Admin alone. One that isn't given stays: the page leaves out the selection form while papers are off. */
export const setStageDays = (actor: Actor, x: Partial<StageDays>): Promise<void> => peopleWrite(async (tx) => {
  const from = await stageDays(tx), to = { ...from, ...x };
  if (WAITS.some((w) => !Number.isInteger(to[w]) || to[w] < 1 || to[w] > 60)) throw new Refused("Enter whole days, from 1 to 60.");
  await save(tx, STAGE_KEY, to);
  await log(tx, actor, "days", "field", { from, to });
});
