import { prisma } from "./db";
import { open } from "./secrets";
import { peopleIn, type Sight } from "./sight";

export const EXPIRED = "This link has expired. Upload again to get new credentials.";
export type CredentialRow = { userId: string; name: string; loginId: string; email?: string; collegeId: string; password: string; rollNumber?: string; department?: string; batch?: string };
type Payload = { students: CredentialRow[] };

/** Opens a credentials token bound to `actorId`. Returns null for any failure (tamper, expiry, wrong actor) so callers show one generic message. */
export function openCredentials(token: string, actorId: string): CredentialRow[] | null {
  try {
    const p = open<Payload>(token, "credentials", { actorId });
    return Array.isArray(p.students) ? p.students : null;
  } catch {
    return null;
  }
}

/**
 * Re-check at use: still an active candidate in the actor's college scope and password not yet changed.
 * Email, roll number, department and batch are re-read from the DB, so a recipient address never comes from the token or the client.
 */
export async function liveCredentials(rows: CredentialRow[], scope?: Sight): Promise<CredentialRow[]> {
  const live = await prisma.user.findMany({
    where: { id: { in: rows.map((s) => s.userId) }, role: "CANDIDATE", active: true, mustChangePassword: true, AND: [peopleIn(scope)] },
    select: { id: true, email: true, collegeId: true, rollNumber: true, department: true, batch: true },
  });
  const byId = new Map(live.map((x) => [x.id, x]));
  return rows.flatMap((s) => {
    const l = byId.get(s.userId);
    return l?.collegeId ? [{ ...s, email: l.email ?? undefined, collegeId: l.collegeId, rollNumber: l.rollNumber ?? undefined, department: l.department ?? undefined, batch: l.batch ?? undefined }] : [];
  });
}
