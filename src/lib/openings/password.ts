/**
 * Choosing a password from the private link one got when applying (hiring-plan, DESIGN section 7). It reaches only an account that this very application
 * made, that nobody has signed in to, and that has no offer: anything else would let whoever holds a link sign as someone.
 */
import { hashPassword } from "../auth";
import { companyOfSlug } from "../company";
import { prisma, runAs } from "../db";
import { behindOffer } from "../offers/access";
import type { Tx } from "../people/changes";
import { rateLimit } from "../ratelimit";
import { fingerprint } from "./applicants";
import { holdOpening } from "./openings";

const TRIES = 10; // an hour for each link

/** Whose account it is, if this link may still set its password. */
async function reaches(code: string, db: Tx | typeof prisma = prisma): Promise<{ openingId: string; userId: string } | null> {
  const a = await db.application.findFirst({
    where: {
      statusHash: fingerprint(code), linkById: null, sameAsId: null, movedAt: { not: null }, stoppedAt: null, withdrawnAt: null, accountMade: true,
      opening: { state: { not: "CLOSED" } }, user: { role: "CANDIDATE", active: true, lastLoginAt: null, employee: null },
    },
    select: { openingId: true, userId: true, createdAt: true, user: { select: { createdAt: true } } },
  });
  if (a?.user && a.user.createdAt < a.createdAt) return null; // an earlier application made it, perhaps someone else's
  return a?.userId && !(await behindOffer([a.userId], db)).size ? { openingId: a.openingId, userId: a.userId } : null;
}

export async function mayChoose(slug: string, code: string): Promise<boolean> {
  const company = await companyOfSlug(slug);
  return !!company && runAs(company.id, async () => !!(await reaches(code)));
}

/** "set", "no" (never saying why), "busy", or what to change about the password. */
export async function choosePassword(slug: string, code: string, password: string): Promise<string> {
  const company = await companyOfSlug(slug);
  if (!company) return "no";
  return runAs(company.id, async () => {
    if (!(await rateLimit(`choose:${fingerprint(code)}`, TRIES, 60 * 60_000))) return "busy";
    if (password.length < 10) return "Use at least 10 characters.";
    if (password.length > 200) return "Keep it to 200 characters.";
    if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) return "Include at least one letter and one number.";
    const found = await reaches(code);
    if (!found) return "no";
    const passwordHash = await hashPassword(password); // slow, so before anything is held
    return prisma.$transaction(async (tx) => {
      await holdOpening(tx, found.openingId); // moving, turning down, withdrawing and closing hold it too
      const now = await reaches(code, tx);
      if (!now) return "no";
      const { count } = await tx.user.updateMany({ where: { id: now.userId, lastLoginAt: null }, data: { passwordHash, mustChangePassword: false, passwordChangedAt: new Date() } });
      if (!count) return "no";
      await tx.auditLog.create({ data: { actorId: now.userId, action: "choose-password", entity: "user", entityId: now.userId } });
      return "set";
    });
  });
}
