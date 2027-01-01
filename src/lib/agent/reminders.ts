/**
 * What somebody decides about being reminded, and when what the agent kept goes (agent-chases Part D, BR-7). Always the signed-in person's own; the
 * lists ask again each time, so both count at once.
 */
import { prisma } from "../db";
import { Refused } from "../people/changes";
import { addDays, type Day } from "../people/fields";
import { digits } from "./words";

/** What they agree to, kept as they read it. */
export const MY_NUMBER = "My manager sees this number and may send me reminders on WhatsApp.";
const KEEP_DAYS = 90;

export async function myReminders(userId: string): Promise<{ off: boolean; number: string | null }> {
  const r = await prisma.workReminder.findUnique({ where: { userId } });
  return { off: r?.off ?? false, number: r?.number ? `+${r.number}` : null };
}

export async function giveNumber(userId: string, typed: string, yes: boolean): Promise<void> {
  const number = digits(typed);
  if (!number) throw new Refused("Enter the number with its country code, such as +91 98765 43210.");
  if (!yes) throw new Refused("Tick the box to allow it.");
  const to = { number, consentText: MY_NUMBER, consentAt: new Date() };
  await prisma.workReminder.upsert({ where: { userId }, update: to, create: { userId, ...to } });
}
const NONE = { number: null, consentText: null, consentAt: null };
export const dropNumber = async (userId: string): Promise<void> => { await prisma.workReminder.updateMany({ where: { userId }, data: NONE }); };
export const wantReminders = async (userId: string, yes: boolean): Promise<void> => { await prisma.workReminder.upsert({ where: { userId }, update: { off: !yes }, create: { userId, off: !yes } }); };

/** Once an hour; the second time there is nothing left to do. Who is deleted takes everything along by itself. */
export async function purgeAgent(today: Day): Promise<void> {
  const before = new Date(addDays(today, -KEEP_DAYS));
  await prisma.agentMessage.deleteMany({ where: { writtenOn: { lt: before } } });
  await prisma.agentAsk.deleteMany({ where: { endedOn: { lt: before } } });
  await prisma.$executeRaw`UPDATE "WorkReminder" r SET "number" = NULL, "consentText" = NULL, "consentAt" = NULL FROM employees_as_of(${today}::date) t WHERE t."userId" = r."userId" AND t."status" = 'left' AND r."number" IS NOT NULL`;
  // An application was deleted and its account stays for a test: the agent writes to nobody without an application.
  const gone = (await prisma.user.findMany({ where: { role: "CANDIDATE", applications: { none: {} }, employee: null, OR: [{ agentAsks: { some: {} } }, { agentMessages: { some: {} } }] }, select: { id: true } })).map((u) => u.id);
  await prisma.agentMessage.deleteMany({ where: { toId: { in: gone } } });
  await prisma.agentAsk.deleteMany({ where: { userId: { in: gone }, endedOn: { not: null } } });
}
