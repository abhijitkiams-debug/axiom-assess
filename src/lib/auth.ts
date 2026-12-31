import "server-only";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { opens } from "./access";
import { prisma } from "./db";
import { hasLeft, todayIn } from "./people/fields";
import { SESSION_COOKIE, SESSION_TTL_SECONDS, signSession, signedOutPath, tokenRevoked, verifySession, type Role, type SessionUser } from "./session";

export type { Role, SessionUser };

export async function hashPassword(pw: string) {
  return bcrypt.hash(pw, 10);
}
export async function checkPassword(pw: string, hash: string) {
  return bcrypt.compare(pw, hash);
}

/**
 * Returns the current user, re-validated against the database so that
 * deactivated accounts, role changes, a suspended company or a last day that has passed take effect immediately.
 */
export async function getSession(): Promise<SessionUser | null> {
  const token = cookies().get(SESSION_COOKIE)?.value;
  const s = await verifySession(token);
  if (!s) return null;
  const [u, company] = await Promise.all([
    prisma.user.findUnique({ where: { id: s.id }, select: { id: true, role: true, name: true, email: true, loginId: true, collegeId: true, companyId: true, active: true, mustChangePassword: true, passwordChangedAt: true, employee: { select: { periods: { select: { joinedOn: true, lastDay: true } } } } } }),
    prisma.company.findUnique({ where: { id: s.companyId }, select: { status: true, timeZone: true } }),
  ]);
  if (!u || !u.active || company?.status !== "ACTIVE" || tokenRevoked(s.iat, u.passwordChangedAt) || (u.employee && hasLeft(u.employee.periods, todayIn(company.timeZone)))) return null;
  return { id: u.id, role: u.role, name: u.name, email: u.email, loginId: u.loginId, collegeId: u.collegeId, companyId: u.companyId, mustChangePassword: u.mustChangePassword };
}

/** No valid user: clear a leftover cookie via logout, else go to /login (specs/bugs/stale-session-loop). */
export function signedOut(): never {
  redirect(signedOutPath(!!cookies().get(SESSION_COOKIE)));
}

export async function requireRole(...roles: Role[]): Promise<SessionUser> {
  const s = await getSession();
  if (!s) signedOut();
  if (!opens(roles, s.role)) notFound();
  // Temporary passwords (CSV import, admin reset) must be replaced before anything else.
  if (s.mustChangePassword) redirect("/account/password");
  return s;
}

/** For route handlers: returns user or null (caller responds 401/403). */
export async function apiUser(...roles: Role[]): Promise<SessionUser | null> {
  const s = await getSession();
  if (!s || s.mustChangePassword || (roles.length && !opens(roles, s.role))) return null;
  return s;
}

export async function startSession(u: SessionUser) {
  const token = await signSession(u);
  cookies().set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === "true" : process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export function endSession() {
  cookies().delete(SESSION_COOKIE);
}

/** Scope helper: college admins only see their own institution. */
export function collegeScope(u: SessionUser): string | undefined {
  return u.role === "COLLEGE_ADMIN" ? u.collegeId ?? "__none__" : undefined;
}

export async function audit(actorId: string | null, action: string, entity: string, entityId?: string, meta?: object) {
  await prisma.auditLog.create({ data: { actorId, action, entity, entityId, meta: meta as object | undefined } }).catch(() => {});
}
