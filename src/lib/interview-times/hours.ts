/** When an interviewer takes interviews, how many a day at most, and their own meeting link (hiring-plan FR-B1). Only ever their own: the caller passes who is signed in. */
import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { Refused } from "../people/changes";
import { parseHours, type HoursOn } from "./free";

export type Hours = { hours: HoursOn[]; most: number; link: string | null };

export async function hoursOf(userId: string): Promise<Hours | null> {
  const h = await prisma.interviewHours.findUnique({ where: { userId }, select: { hours: true, most: true, link: true } });
  return h && { ...h, hours: h.hours as HoursOn[] };
}

/** What is held or booked already stays; it is asked about or moved on its own. */
export async function saveHours(userId: string, input: { hours: unknown; most: unknown; link: unknown }): Promise<void> {
  const x = parseHours(input);
  if ("error" in x) throw new Refused(x.error);
  const data = { ...x, hours: x.hours as Prisma.InputJsonArray };
  await prisma.$transaction([
    prisma.interviewHours.upsert({ where: { userId }, create: { userId, ...data }, update: data }),
    prisma.auditLog.create({ data: { actorId: userId, action: "interview.hours", entity: "user", entityId: userId, meta: { hours: data.hours, most: x.most } } }),
  ]);
}
