/**
 * How long probation and notice are, and what has to be done when someone leaves (time-and-exit FR-B1, FR-B6, FR-B8). Kept as settings.
 * An exit takes its own copy of the tasks when it is confirmed. Who may change them is checked by the caller (BR-2).
 */
import { companyId, prisma } from "../db";
import { put, taskFrom, type TaskInput } from "../offers/setup";
import { peopleWrite, Refused, type Actor, type Tx } from "../people/changes";
import { isDay, TYPE_LABEL, type Day } from "../people/fields";
import { byExact, type Term } from "./dates";
import { EXIT_KINDS, isOneOf, type ExitKind } from "./words";

/** `days` count from the last day. `needed`: letters wait for it. `kinds`: only for these kinds of exit; empty means all. */
export type ExitTaskInput = TaskInput & { needed: boolean };
export type ExitTaskAsk = ExitTaskInput & { id: string; kinds: ExitKind[] };
/** `on`: probation starts by itself for whoever joins on this day or later. */
type Setup = { on: Day | null; terms: Term[]; tasks: ExitTaskAsk[] };

/** SPEC section 9, for HR to change. */
const REST: Term = { id: "rest", entityId: null, employmentType: null, months: 6, noticeDuring: 30, noticeAfter: 60 };
const START_TASKS: ExitTaskAsk[] = [
  { id: "handover", name: "Hand over their work", owner: "MANAGER", ownerId: null, days: -1, needed: false, kinds: ["RESIGNED", "RETRENCHED", "CONTRACT_END", "RETIRED"] },
  { id: "things", name: "Collect the laptop, ID card and keys", owner: "HR", ownerId: null, days: 0, needed: true, kinds: [] },
  { id: "accounts", name: "Close their email and other accounts", owner: "HR", ownerId: null, days: 0, needed: false, kinds: [] },
];
const KEY = { on: "exit.probation", terms: "exit.terms", tasks: "exit.tasks" } as const;
const MAX = 50;

export async function exitSetup(db: Tx | typeof prisma = prisma): Promise<Setup> {
  const rows = new Map((await db.setting.findMany({ where: { key: { in: Object.values(KEY) } } })).map((r) => [r.key, r.value as unknown]));
  return {
    on: (rows.get(KEY.on) as { on: Day | null } | undefined)?.on ?? null,
    terms: [...((rows.get(KEY.terms) as Term[] | undefined) ?? [REST])].sort(byExact),
    tasks: (rows.get(KEY.tasks) as ExitTaskAsk[] | undefined) ?? START_TASKS,
  };
}

const change = <K extends keyof Setup>(actor: Actor, what: K, fn: (tx: Tx, now: Setup[K]) => Setup[K] | Promise<Setup[K]>) =>
  peopleWrite(async (tx) => {
    const was = (await exitSetup(tx))[what], next = await fn(tx, was);
    if (Array.isArray(next) && next.length > MAX) throw new Refused(`Keep it to ${MAX}.`);
    const value = (what === "on" ? { on: next } : next) as object;
    await tx.setting.upsert({ where: { companyId_key: { companyId: companyId(), key: KEY[what] } }, update: { value }, create: { key: KEY[what], value } });
    await tx.auditLog.create({ data: { actorId: actor.id, action: `exit.${what}`, entity: "settings", entityId: KEY[what], meta: { from: was, to: next } } });
  });

export const setProbationStart = (actor: Actor, on: Day | null) => {
  if (on !== null && !isDay(on)) throw new Refused("Enter a real date.");
  return change(actor, "on", () => on);
};

export const saveTerm = (actor: Actor, id: string | null, x: Omit<Term, "id">) =>
  change(actor, "terms", async (tx, now) => {
    if (!Number.isInteger(x.months) || x.months < 0 || x.months > 24) throw new Refused("Enter the months of probation, from 0 to 24.");
    for (const n of [x.noticeDuring, x.noticeAfter]) if (!Number.isInteger(n) || n < 0 || n > 365) throw new Refused("Enter the days of notice, from 0 to 365.");
    if (x.entityId && !(await tx.orgItem.count({ where: { id: x.entityId, kind: "LEGAL_ENTITY" } }))) throw new Refused("Choose a legal entity from the list.");
    if (x.employmentType && !isOneOf(TYPE_LABEL, x.employmentType)) throw new Refused("Choose an employment type from the list.");
    const was = now.find((t) => t.id === id);
    if (was && !was.entityId && !was.employmentType && (x.entityId || x.employmentType)) throw new Refused("This entry is for everyone else, so it stays for everyone else. Add another one.");
    if (now.some((t) => t.id !== id && t.entityId === x.entityId && t.employmentType === x.employmentType)) throw new Refused("There is already an entry for them. Change that one.");
    const { entityId, employmentType, months, noticeDuring, noticeAfter } = x;
    return put(now, id, { entityId, employmentType, months, noticeDuring, noticeAfter });
  });

export const removeTerm = (actor: Actor, id: string) =>
  change(actor, "terms", (_, now) => {
    const t = now.find((x) => x.id === id);
    if (t && !t.entityId && !t.employmentType) throw new Refused("The entry for everyone else has to stay.");
    return now.filter((x) => x.id !== id);
  });

export const saveExitAsk = (actor: Actor, id: string | null, x: Omit<ExitTaskAsk, "id">) =>
  change(actor, "tasks", async (tx, now) => {
    if (x.kinds.some((k) => !isOneOf(EXIT_KINDS, k))) throw new Refused("Choose the kinds of exit from the list.");
    return put(now, id, { ...(await taskFrom(tx, { ...x, kindId: null })), needed: x.needed, kinds: [...new Set(x.kinds)] });
  });
export const removeExitAsk = (actor: Actor, id: string) => change(actor, "tasks", (_, now) => now.filter((x) => x.id !== id));
