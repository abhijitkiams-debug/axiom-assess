import { prisma } from "@/lib/db";
import { open } from "@/lib/secrets";
import { CalendarDisconnected, refreshAccess } from "@/lib/google-calendar";

export const CALENDAR_ROLES = ["SUPER_ADMIN", "HR", "INTERVIEWER"] as const;

/** A fresh access token for this user's Google Calendar. Marks the connection revoked when Google says so. */
export async function accessFor(userId: string): Promise<string> {
  const c = await prisma.calendarConnection.findUnique({ where: { userId } });
  if (!c || c.revokedAt) throw new CalendarDisconnected();
  try {
    return await refreshAccess(open<string>(c.refreshTokenEnc, "google-refresh", { actorId: userId }));
  } catch (e) {
    if (e instanceof CalendarDisconnected) await prisma.calendarConnection.update({ where: { userId }, data: { revokedAt: new Date() } });
    throw e;
  }
}
