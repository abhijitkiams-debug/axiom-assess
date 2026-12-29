/**
 * Closing a leaver's access at once (time-and-exit FR-B10). At the end of the last day the session check already shuts them out. This switches
 * the account off, whatever its role, so their next click is refused. The account itself stays.
 */
import { prisma } from "../db";
import type { Person, Viewer } from "../people/access";
import { isAdmin, lastingAdmins, Refused, type Tx } from "../people/changes";
import type { Role } from "../session";
import { change, did, type Held } from "./exits";

export type Account = { id: string; email: string | null; role: Role; active: boolean };
const select = { id: true, email: true, role: true, active: true } as const;
/** The account they sign in with, and one that has their work email without being linked to anyone. */
export async function accessOf(p: Pick<Person, "userId" | "workEmail">, db: Tx | typeof prisma = prisma): Promise<{ own: Account | null; other: Account[] }> {
  const [own, other] = await Promise.all([
    p.userId ? db.user.findUnique({ where: { id: p.userId }, select }) : null,
    p.workEmail ? db.user.findMany({ where: { email: { equals: p.workEmail.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" }, active: true, employee: null }, select }) : [],
  ]);
  return { own, other };
}

async function shut(tx: Tx, v: Viewer, e: Held, u: Account) {
  if (u.role === "SUPER_ADMIN") {
    if (!(await isAdmin(tx, { id: v.userId, today: v.today }))) throw new Refused("Only a Company Admin can close a Company Admin’s account.");
    if (!(await lastingAdmins(tx, u.id))) throw new Refused("The company would be left without a Company Admin. Make someone else one first, under Users.");
  }
  await tx.user.update({ where: { id: u.id }, data: { active: false }, select: { id: true } });
  await tx.exit.update({ where: { id: e.id }, data: { accessClosedAt: new Date(), accessClosedById: v.userId }, select: { id: true } });
  await did(tx, v, e.employeeId, e.id, "access closed", { email: u.email ?? "", role: u.role });
}
const now = (tx: Tx, e: Held) => tx.employee.findUniqueOrThrow({ where: { id: e.employeeId }, select: { userId: true, workEmail: true } });

/** Their own account. What else is open is told, not closed: it may be someone else's by now. */
export const closeAccess = (v: Viewer, exitId: string) => change(v, exitId, async (tx, e) => {
  const { own, other } = await accessOf(await now(tx, e), tx);
  if (own && !own.active) throw new Refused("Their sign-in is already closed.");
  if (own) await shut(tx, v, e, own);
  return { closed: own ? [own.email] : [], stillOpen: other.map((o) => o.email) };
});

/** One HR was shown as still open. HR types the work email, so only a Company Admin may say that the account is theirs. */
export const closeOther = (v: Viewer, exitId: string, userId: string) => change(v, exitId, async (tx, e) => {
  if (!(await isAdmin(tx, { id: v.userId, today: v.today }))) throw new Refused("Only a Company Admin can close an account that isn’t linked to their record.");
  const u = (await accessOf(await now(tx, e), tx)).other.find((o) => o.id === userId);
  if (!u) throw new Refused("That account has changed. Reload the page.");
  await shut(tx, v, e, u);
});
