/**
 * What every joiner is asked for and what has to be done for them (offer-and-join FR-B2, FR-B5). Two lists per company, kept as settings.
 * A joining takes its own copy when it starts, so a change here is for whoever accepts next. Who may change them is checked by the caller.
 */
import { randomUUID } from "node:crypto";
import { companyId, prisma } from "../db";
import { paperSetup } from "../field/paper-list";
import { peopleWrite, Refused, type Actor, type Tx } from "../people/changes";
import { hasLeft, TYPE_LABEL, type Day, type EmploymentType } from "../people/fields";

/** `types`: only for these employment types; empty means everyone. */
export type DocumentAsk = { id: string; name: string; why: string; required: boolean; types?: EmploymentType[] };
export const OWNERS = { HR: "HR", MANAGER: "Their manager", PERSON: "One person", DESK: "A desk" } as const;
export type Owner = keyof typeof OWNERS;
/** `days` count from the joining date; before it they are negative. `kindId`: the kind of item to have ready, from that desk (run-the-day FR-B9). */
export type TaskInput = { name: string; owner: Owner; ownerId: string | null; deskId?: string | null; kindId?: string | null; days: number };
export type TaskAsk = TaskInput & { id: string };

/** What a company starts from. 8_joining gives the same four to whoever accepted before it. */
export const START_DOCUMENTS: DocumentAsk[] = [
  { id: "photo-id", name: "Photo ID", why: "To confirm who you are.", required: true },
  { id: "address-proof", name: "Address proof", why: "To confirm where you live.", required: true },
  { id: "qualification", name: "Highest qualification", why: "To confirm your education.", required: true },
  { id: "relieving-letter", name: "Relieving letter from your last employer", why: "To confirm that you have left your last job.", required: false },
];

const KEY = { documents: "joining.documents", tasks: "joining.tasks" } as const;
type Lists = { documents: DocumentAsk[]; tasks: TaskAsk[] };
const MAX = 30;

export async function joiningSetup(db: Tx | typeof prisma = prisma): Promise<Lists> {
  const rows = new Map((await db.setting.findMany({ where: { key: { in: Object.values(KEY) } } })).map((r) => [r.key, r.value as unknown]));
  return { documents: (rows.get(KEY.documents) as DocumentAsk[] | undefined) ?? START_DOCUMENTS, tasks: (rows.get(KEY.tasks) as TaskAsk[] | undefined) ?? [] };
}

/** Changes one of the lists, one change at a time in a company. */
const change = <K extends keyof Lists>(actor: Actor, list: K, fn: (tx: Tx, now: Lists[K]) => Lists[K] | Promise<Lists[K]>) =>
  peopleWrite(async (tx) => {
    const value = await fn(tx, (await joiningSetup(tx))[list]);
    if (value.length > MAX) throw new Refused(`Keep it to ${MAX}.`);
    await tx.setting.upsert({ where: { companyId_key: { companyId: companyId(), key: KEY[list] } }, update: { value }, create: { key: KEY[list], value } });
    await tx.auditLog.create({ data: { actorId: actor.id, action: `joining.${list}`, entity: "settings", entityId: KEY[list] } });
  });
/** The list with this one added, or changed in its place. */
export function put<T extends { id: string }>(now: T[], id: string | null, x: Omit<T, "id">): T[] {
  if (id === null) return [...now, { ...x, id: randomUUID() } as T];
  if (!now.some((r) => r.id === id)) throw new Refused("That entry was not found. Reload the page.");
  return now.map((r) => (r.id === id ? ({ ...x, id } as T) : r));
}

export function saveDocumentAsk(actor: Actor, id: string | null, x: Omit<DocumentAsk, "id">) {
  const [name, why] = [x.name.trim(), x.why.trim()];
  return change(actor, "documents", (_, now) => {
    if (!name || name.length > 100) throw new Refused("Name the document, in up to 100 characters.");
    if (!why || why.length > 200) throw new Refused("Say why you ask for it, in up to 200 characters. The joiner reads this.");
    if (x.types?.some((t) => !Object.hasOwn(TYPE_LABEL, t))) throw new Refused("Choose employment types from the list.");
    if (now.some((d) => d.id !== id && d.name.toLowerCase() === name.toLowerCase())) throw new Refused("That document is already in the list.");
    return put(now, id, { name, why, required: x.required, types: x.types ?? [] });
  });
}

/** A task that can be saved, for the list or for one joiner. */
export async function taskFrom(tx: Tx, x: TaskInput): Promise<TaskInput> {
  const name = x.name.trim();
  if (!name || name.length > 200) throw new Refused("Say what the task is, in up to 200 characters.");
  if (!Object.hasOwn(OWNERS, x.owner)) throw new Refused("Choose who does it from the list.");
  if (!Number.isInteger(x.days) || Math.abs(x.days) > 365) throw new Refused("Enter a number of days, up to 365.");
  if (x.owner === "PERSON" && !(x.ownerId && (await tx.employee.findUnique({ where: { id: x.ownerId }, select: { id: true } })))) throw new Refused("Choose the person from the list.");
  const [deskId, kindId] = x.owner === "DESK" ? [x.deskId ?? null, x.kindId || null] : [null, null];
  if (x.owner === "DESK" && !(deskId && (await tx.desk.count({ where: { id: deskId } })))) throw new Refused("Choose the desk from the list.");
  if (kindId && !(await tx.assetKind.count({ where: { id: kindId, deskId: deskId! } }))) throw new Refused("Choose something this desk looks after.");
  return { name, owner: x.owner, ownerId: x.owner === "PERSON" ? x.ownerId : null, deskId, kindId, days: x.days };
}
export const saveTaskAsk = (actor: Actor, id: string | null, x: TaskInput) => change(actor, "tasks", async (tx, now) => put(now, id, await taskFrom(tx, x)));

export const removeAsk = <K extends keyof Lists>(actor: Actor, list: K, id: string) => change(actor, list, (_, now) => (now as { id: string }[]).filter((r) => r.id !== id) as Lists[K]);

/** The offer was just accepted: what they are asked for, and what others have to do. */
export async function startJoining(tx: Tx, offerId: string, today: Day): Promise<void> {
  const o = await tx.offer.findUniqueOrThrow({ where: { id: offerId }, select: { live: true, joining: { select: { id: true } }, versions: { select: { number: true, joinOn: true, employmentType: true } } } });
  const v = o.versions.find((x) => x.number === o.live)!;
  const joinOn = v.joinOn!; // an offer can't be approved without one
  // shortcut: accepted again on new terms, they keep the documents and tasks they had, also when the employment type changed; ask for documents by hand until that is common.
  if (o.joining) return void (await tx.joining.update({ where: { id: o.joining.id }, data: { joinOn, moveReason: null }, select: { id: true } }));
  const { documents: list, tasks } = await joiningSetup(tx);
  // Someone in a mandate handed in their papers before the offer (field-hiring DESIGN-PART-B, row 4).
  const documents = (await paperSetup(tx)).on && (await tx.mandate.count({ where: { opening: { drive: { offers: { some: { id: offerId } } } } } })) ? [] : list;
  const owners = await tx.employee.findMany({ where: { id: { in: tasks.flatMap((t) => t.ownerId ?? []) } }, select: { id: true, periods: true } });
  const here = new Set(owners.filter((e) => !hasLeft(e.periods, today)).map((e) => e.id));
  await tx.joining.create({
    data: {
      offerId, joinOn,
      documents: documents.filter((d) => !d.types?.length || (v.employmentType && d.types.includes(v.employmentType))),
      // Someone who has left can't do it any more, so HR gets it.
      tasks: { create: tasks.map(({ name, owner, ownerId, deskId, kindId, days }) => (owner === "PERSON" && !here.has(ownerId!) ? { name, owner: "HR", days } : { name, owner, ownerId, deskId, kindId, days })) },
    },
    select: { id: true },
  });
}
