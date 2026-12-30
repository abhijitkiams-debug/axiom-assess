/** The picture that shows an interview took place, where its round asks for one (hiring-plan FR-A1, DESIGN section 7). Cleaned like a profile photo, and sealed. */
import type { Role } from "@prisma/client";
import { isHiringAdmin, isId } from "./access";
import { prisma } from "./db";
import { canEditScorecard, fmtIST } from "./interviews";
import { yours } from "./openings/referrals";
import { Refused } from "./people/changes";
import { cleanJpeg } from "./people/photo-clean";
import { openBytes, sealBytes } from "./secrets";

type Who = { id: string; role: Role };
const purpose = (bookingId: string) => `interview-proof:${bookingId}`;
const booking = async (id: string) => (isId(id) ? prisma.interviewBooking.findUnique({ where: { id }, include: { round: { select: { proof: true, driveId: true } }, proof: { select: { createdAt: true } } } }) : null);

/** Whoever may write the scorecard adds it, for as long as they may; the next one replaces it. */
export async function saveProof(u: Who, bookingId: string, bytes: Uint8Array): Promise<string> {
  const b = await booking(bookingId);
  if (!b || b.status === "CANCELLED" || !(isHiringAdmin(u) || b.interviewerId === u.id)) throw new Refused("Interview not found.");
  if (await prisma.roundDecision.count({ where: { roundId: b.roundId, userId: b.studentId } })) throw new Refused("This round is already decided, so the picture can’t be changed.");
  if (!canEditScorecard(u, b, false)) throw new Refused(`You can add the picture when the interview starts, ${fmtIST(b.startsAt)}.`);
  const [mine] = await yours(u.id, { users: [b.studentId] });
  if (mine?.own || (mine && u.role !== "INTERVIEWER")) throw new Refused("You referred this person, or it’s your own interview. Someone else has to add the picture.");
  const clean = cleanJpeg(bytes);
  if (!clean) throw new Refused("This picture can’t be used. Choose a JPEG of at most 300 KB.");
  const data = { type: "jpg", size: clean.length, data: new Uint8Array(sealBytes(clean, purpose(b.id))), createdAt: new Date() };
  await prisma.$transaction([
    prisma.interviewProof.upsert({ where: { bookingId: b.id }, create: { bookingId: b.id, ...data }, update: data, select: { bookingId: true } }),
    prisma.auditLog.create({ data: { actorId: u.id, action: "interview.proof", entity: "interview", entityId: b.id, meta: { driveId: b.round.driveId } } }),
  ]);
  return b.id;
}

/** For HR, and for that interviewer while the interview is theirs; null to anyone else. */
export async function proofFor(u: Who, bookingId: string): Promise<Uint8Array | null> {
  const b = await booking(bookingId);
  if (!b?.proof || !(isHiringAdmin(u) || (b.interviewerId === u.id && b.status !== "CANCELLED"))) return null;
  const row = await prisma.interviewProof.findUnique({ where: { bookingId: b.id }, select: { data: true } });
  return row && openBytes(row.data, purpose(b.id));
}

/** The round asks for a picture, and there is none since the interview began: one of an earlier time that was cancelled doesn't count. */
export async function needsProof(bookingId: string): Promise<boolean> {
  const b = await booking(bookingId);
  return !!b?.round.proof && !(b.proof && b.proof.createdAt >= b.startsAt);
}
