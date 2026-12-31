/** What to send someone who has just been moved into the rounds of this job. */
import { companyId, prisma } from "../db";
import { getBaseUrl } from "../settings";
import type { Moved } from "./deciding";

export async function signInMessage(openingId: string): Promise<(m: Moved) => string> {
  const [base, job, company] = await Promise.all([getBaseUrl(), prisma.opening.findUniqueOrThrow({ where: { id: openingId }, select: { drive: { select: { title: true } } } }), prisma.company.findUniqueOrThrow({ where: { id: companyId() }, select: { name: true } })]);
  return (m) => `Hello ${m.name}, you have moved to the next step for ${job.drive.title} at ${company.name}. Sign in at ${base}/login with ${m.email} and ${m.password ? `this one-time password: ${m.password} You will choose your own after that.` : "the password you already use."}`;
}
