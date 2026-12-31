// interview-scheduling: claim the booking row before calling Google, so two HR users booking the same
// student at once can't both create calendar events (review finding 2). The db is passed in for tests.

type Key = { roundId: string; studentId: string };
type Slot = { interviewerId: string; startsAt: Date; minutes: number; createdById: string };
/** Nobody is asked: a person set the time (hiring-plan FR-B9). */
export const NOT_ASKED = { askedAt: null, interviewerYesAt: null, studentYesAt: null, interviewerSince: null, studentSince: null, changes: null, tried: [] as string[] };
type Prior = Slot & { status: string; eventId: string | null; meetUrl: string | null; why: string | null } & { [K in keyof typeof NOT_ASKED]: unknown };
export type Claim = { id: string; prior: Prior | null };

// A structural slice of the Prisma client, so tests can pass a fake.
type Db = { interviewBooking: { findUnique(a: any): Promise<any>; create(a: any): Promise<{ id: string }>; updateMany(a: any): Promise<{ count: number }>; delete(a: any): Promise<unknown>; update(a: any): Promise<unknown> } };

const TAKEN = { error: "This person already has an interview in this round. Reschedule it instead." };

/** Writes a BOOKED row (no event yet) or refuses if there is an interview already. A time the plan only holds gives way: what was asked no longer counts. */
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
  if (row.status !== "CANCELLED" && row.status !== "HELD") return TAKEN;
  const { count } = await db.interviewBooking.updateMany({ where: { id: row.id, status: row.status }, data: { ...data, ...NOT_ASKED, why: null } });
  if (!count) return TAKEN;
  const { interviewerId, startsAt, minutes, eventId, meetUrl, createdById, status, why, askedAt, interviewerYesAt, studentYesAt, interviewerSince, studentSince, changes, tried } = row;
  return { id: row.id, prior: { interviewerId, startsAt, minutes, eventId, meetUrl, createdById, status, why, askedAt, interviewerYesAt, studentYesAt, interviewerSince, studentSince, changes, tried } };
}

/** Undoes a claim: a new row is deleted, any other goes back to how it was. */
export async function releaseClaim(db: Db, c: Claim): Promise<void> {
  if (!c.prior) return void (await db.interviewBooking.delete({ where: { id: c.id } }));
  try {
    await db.interviewBooking.update({ where: { id: c.id }, data: c.prior });
  } catch (e) {
    if (c.prior.status !== "HELD") throw e;
    // Someone else got the held time meanwhile: the plan proposes another.
    await db.interviewBooking.update({ where: { id: c.id }, data: { ...c.prior, status: "CANCELLED", why: "AGAIN" } });
  }
}
