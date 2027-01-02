/** Edge-safe session token helpers (used by middleware and server code). */
import { SignJWT, jwtVerify } from "jose";
import type { Staff } from "./modules";

export type Role = "SUPER_ADMIN" | "COLLEGE_ADMIN" | "CANDIDATE" | "HR" | "INTERVIEWER" | "VIEWER" | "EMPLOYEE" | "RECRUITER" | "STAFF";
export interface SessionUser {
  id: string;
  role: Role;
  staff?: Staff | null; // for STAFF, what their company's role opens; from the database at every request, never from the cookie
  name: string;
  email: string | null;
  loginId?: string | null;
  collegeId: string | null;
  companyId: string;
  mustChangePassword?: boolean;
  iat?: number; // token issue time in seconds, set by verifySession
}

/** Our own company's fixed id (prisma/migrations/2_companies). */
export const OUR_COMPANY = "home";

export const SESSION_COOKIE = "iqp_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 10;

export function sessionSecret() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error("AUTH_SECRET must be set to at least 32 characters");
  return new TextEncoder().encode(s);
}

export async function signSession(u: SessionUser): Promise<string> {
  return new SignJWT({ role: u.role, name: u.name, email: u.email, loginId: u.loginId ?? null, collegeId: u.collegeId, companyId: u.companyId })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(u.id)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(sessionSecret());
}

export async function verifySession(token: string | undefined): Promise<SessionUser | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, sessionSecret(),{ algorithms: ["HS256"] });
    return {
      id: payload.sub!,
      role: payload.role as Role,
      name: payload.name as string,
      email: (payload.email as string | null) ?? null,
      loginId: (payload.loginId as string | null | undefined) ?? null,
      collegeId: (payload.collegeId as string | null) ?? null,
      companyId: (payload.companyId as string | undefined) ?? OUR_COMPANY, // sessions from before release 3
      iat: payload.iat,
    };
  } catch {
    return null;
  }
}

/** A token issued (JWT iat, seconds) before the last password change is no longer valid. */
export function tokenRevoked(iat: number | undefined, passwordChangedAt: Date | null): boolean {
  if (!iat || !passwordChangedAt) return false;
  return iat < Math.floor(passwordChangedAt.getTime() / 1000); // same second = the fresh session issued with the change
}

/** Where to send a request with no valid user: a leftover cookie goes through logout so /login can't bounce it back. */
export function signedOutPath(hasCookie: boolean) {
  return hasCookie ? "/api/auth/logout" : "/login";
}

export function homeFor(role: Role) {
  return role === "CANDIDATE" ? "/me" : role === "EMPLOYEE" ? "/my" : role === "RECRUITER" ? "/console/mandates" : "/console";
}
