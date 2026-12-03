import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { prisma } from "./db";
import { SESSION_COOKIE, SESSION_TTL_SECONDS, signSession, verifySession, type Role, type SessionUser } from "./session";

export type { Role, SessionUser };

export async function hashPassword(pw: string) {
  return bcrypt.hash(pw, 10);
}
export async function checkPassword(pw: string, hash: string) {
  return bcrypt.compare(pw, hash);
}

/**
 * Returns the current user, re-validated against the database so that
 * deactivated accounts or role changes take effect immediately.
 */
export async function getSession(): Promise<SessionUser | null> {
  const token = cookies().get(SESSION_COOKIE)?.value;
  const s = await verifySession(token);
  if (!s) return null;
  const u = await prisma.user.findUnique({ where: { id: s.id }, select: { id: true, role: true, name: true, email: true, loginId: true, collegeId: true, active: true, mustChangePassword: true } });
  if (!u || !u.active) return null;
  return { id: u.id, role: u.role, name: u.name, email: u.email, loginId: u.loginId, collegeId: u.collegeId, mustChangePassword: u.mustChangePassword };
}

export async function requireRole(...roles: Role[]): Promise<SessionUser> {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!roles.includes(s.role)) redirect("/login?error=forbidden");
  // Temporary passwords (CSV import, admin reset) must be replaced before anything else.
  if (s.mustChangePassword) redirect("/account/password");
  return s;
}

/** For route handlers: returns user or null (caller responds 401/403). */
export async function apiUser(...roles: Role[]): Promise<SessionUser | null> {
  const s = await getSession();
  if (!s || s.mustChangePassword || (roles.length && !roles.includes(s.role))) return null;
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
