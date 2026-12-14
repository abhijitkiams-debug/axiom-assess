// interview-scheduling: claim the booking row before calling Google, so two HR users booking the same
// student at once can't both create calendar events (review finding 2). The db is passed in for tests.

type Key = { roundId: string; studentId: string };
type Slot = { interviewerId: string; startsAt: Date; minutes: number; createdById: string };
type Prior = Slot & { eventId: string | null; meetUrl: string | null };
export type Claim = { id: string; prior: Prior | null };

// A structural slice of the Prisma client, so tests can pass a fake.
type Db = { interviewBooking: { findUnique(a: any): Promise<any>; create(a: any): Promise<{ id: string }>; updateMany(a: any): Promise<{ count: number }>; delete(a: any): Promise<unknown>; update(a: any): Promise<unknown> } };

const TAKEN = { error: "This student already has an interview in this round. Reschedule it instead." };

/** Writes a BOOKED row (no event yet) or refuses if someone else holds it. */
export async function claimBooking(db: Db, key: Key, slot: Slot): Promise<Claim | { error: string }> {
  const row = await db.interviewBooking.findUnique({ where: { roundId_studentId: key } });
  const data = { ...slot, status: "BOOKED", eventId: null, meetUrl: null };
  if (!row) {
    try {
      return { id: (await db.interviewBooking.create({ data: { ...key, ...data } })).id, prior: null };
    } catch (e) {
      if ((e as { code?: string }).code === "P2002") return TAKEN;
      throw e;
    }
  }
  if (row.status !== "CANCELLED") return TAKEN;
  const { count } = await db.interviewBooking.updateMany({ where: { id: row.id, status: "CANCELLED" }, data });
  if (!count) return TAKEN;
  const { interviewerId, startsAt, minutes, eventId, meetUrl, createdById } = row;
  return { id: row.id, prior: { interviewerId, startsAt, minutes, eventId, meetUrl, createdById } };
}

/** Undoes a claim: a new row is deleted, a rebooked one goes back to how it was. */
export async function releaseClaim(db: Db, c: Claim): Promise<void> {
  if (!c.prior) await db.interviewBooking.delete({ where: { id: c.id } });
  else await db.interviewBooking.update({ where: { id: c.id }, data: { status: "CANCELLED", ...c.prior } });
}
