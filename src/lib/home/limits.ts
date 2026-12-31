/** How many working days each thing may wait before the dashboard calls it late (hr-home FR-B2). Who may change them is checked by the caller. */
import { companyId, prisma } from "../db";
import { peopleWrite, Refused, type Tx } from "../people/changes";

export const LIMITS = {
  applicants: { label: "Applicants to answer", days: 5 },
  rounds: { label: "People waiting for HR in the rounds", days: 2 },
  scorecards: { label: "Scorecards missing", days: 1 },
  exceptions: { label: "Exceptions to answer, in mandates", days: 2 },
  approvals: { label: "Offers to approve", days: 2 },
  documents: { label: "Documents missing, before joining", days: 3 },
  holds: { label: "Joiners on hold", days: 7 },
  leave: { label: "Leave to answer", days: 2 },
  fixes: { label: "Corrections and swaps", days: 2 },
  letters: { label: "Letters asked for", days: 2 },
  resignations: { label: "Resignations to answer", days: 1 },
} as const;
export type LimitKey = keyof typeof LIMITS;
export type Limits = Record<LimitKey, number>;
export const MOST_DAYS = 60;
const KEY = "home.limits", KEYS = Object.keys(LIMITS) as LimitKey[];

export async function homeLimits(db: Tx | typeof prisma = prisma): Promise<Limits> {
  const saved = (await db.setting.findFirst({ where: { key: KEY } }))?.value as Partial<Limits> | undefined;
  return Object.fromEntries(KEYS.map((k) => [k, saved?.[k] ?? LIMITS[k].days])) as Limits;
}

export const setLimits = (actor: { id: string }, x: Limits): Promise<void> => peopleWrite(async (tx) => {
  if (KEYS.some((k) => !Number.isInteger(x[k]) || x[k] < 0 || x[k] > MOST_DAYS)) throw new Refused(`Enter whole days, from 0 to ${MOST_DAYS}.`);
  const from = await homeLimits(tx), to = Object.fromEntries(KEYS.map((k) => [k, x[k]]));
  await tx.setting.upsert({ where: { companyId_key: { companyId: companyId(), key: KEY } }, update: { value: to }, create: { key: KEY, value: to } });
  await tx.auditLog.create({ data: { actorId: actor.id, action: "home.limits", entity: "settings", entityId: KEY, meta: { from, to } } });
});
