/** HR tells the hiring plan to wait, for a whole job or campus drive or for one person, and to go on (hiring-plan FR-A4, FR-A7). Everyone keeps their place. */
import { isId } from "../access";
import { prisma } from "../db";
import { holdOpening } from "../openings/openings";
import { notYours } from "../openings/referrals";
import { Refused, type Actor } from "../people/changes";

/** False when it was so already. */
export async function pauseDrive(actor: Actor, driveId: string, on: boolean): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const d = isId(driveId) ? await tx.drive.findUnique({ where: { id: driveId }, select: { opening: { select: { id: true } } } }) : null;
    if (!d) throw new Refused("Drive not found. Reload the page.");
    if (d.opening) await holdOpening(tx, d.opening.id); // so nobody is on their way while HR reads "paused"
    else await tx.$queryRaw`SELECT 1 FROM "Drive" WHERE "id" = ${driveId} FOR UPDATE`;
    const { count } = await tx.drive.updateMany({ where: { id: driveId, movesPausedAt: on ? null : { not: null } }, data: { movesPausedAt: on ? new Date() : null } });
    if (count) await tx.auditLog.create({ data: { actorId: actor.id, action: on ? "drive.pause" : "drive.goOn", entity: "drive", entityId: driveId } });
    return count > 0;
  });
}

export async function pausePerson(actor: Actor, applicationId: string, on: boolean): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const a = isId(applicationId) ? await tx.application.findUnique({ where: { id: applicationId }, select: { openingId: true } }) : null;
    if (!a) throw new Refused("Application not found. Reload the page.");
    await holdOpening(tx, a.openingId);
    await notYours(actor.id, { applications: [applicationId] }, tx); // letting the plan go on may move them on
    const here = { id: applicationId, withdrawnAt: null, stoppedAt: null, sameAsId: null };
    if (!(await tx.application.count({ where: here }))) throw new Refused("They are not in this job any more. Reload the page.");
    const { count } = await tx.application.updateMany({ where: { ...here, movesPausedAt: on ? null : { not: null } }, data: { movesPausedAt: on ? new Date() : null } });
    if (count) await tx.auditLog.create({ data: { actorId: actor.id, action: on ? "application.pause" : "application.goOn", entity: "application", entityId: applicationId } });
    return count > 0;
  });
}

/** Whether the plan would decide again on what is cleared here, also on a no of HR's. A campus drive has no pause for one person, so there HR is told instead. */
export const staysMoved = async (roundId: string, userIds: string[]) =>
  (await prisma.roundDecision.count({ where: { roundId, userId: { in: userIds }, round: { moves: "PLAN", drive: { movesPausedAt: null } } } })) > 0;
