/** A person's photo: added and removed by them (hr-home D9) or by HR who looks after them (employee-profile FR-6), sealed (ADR-008), gone once they have left. */
import { Prisma } from "@prisma/client";
import { isId } from "../access";
import { prisma } from "../db";
import { openBytes, sealBytes } from "../secrets";
import { findPerson, mayManage, type Viewer } from "./access";
import { log, peopleWrite, Refused } from "./changes";
import { lookedAfter } from "./chart";
import type { Day } from "./fields";
import { cleanJpeg } from "./photo-clean";

const purpose = (id: string) => `employee-photo:${id}`;
/** Without an `id`, one's own. HR's viewer comes from who may change employees. */
async function whose(v: Viewer, id?: string): Promise<string> {
  if (!id && !v.employeeId) throw new Refused("A photo goes on your own record, and you have none here.");
  if (!id || id === v.employeeId) return v.employeeId!;
  const p = isId(id) ? await findPerson(v, id, "full") : null;
  if (!p || !mayManage(v, p)) throw new Refused("Employee not found.");
  if (p.status !== "active" && p.status !== "notice") throw new Refused("You can add a photo from their first day to their last.");
  return p.id;
}

export async function savePhoto(v: Viewer, bytes: Uint8Array, of?: string): Promise<string> {
  const id = await whose(v, of), clean = cleanJpeg(bytes);
  if (!clean) throw new Refused("This photo can’t be used. Choose a JPEG of at most 300 KB.");
  const data = { type: "jpg", size: clean.length, data: new Uint8Array(sealBytes(clean, purpose(id))) };
  await peopleWrite(async (tx) => {
    await tx.employeePhoto.upsert({ where: { employeeId: id }, create: { employeeId: id, ...data }, update: data, select: { employeeId: true } });
    await log(tx, { id: v.userId, today: v.today }, "photo.add", id, {});
  });
  return id;
}

export async function removePhoto(v: Viewer, of?: string): Promise<void> {
  const id = await whose(v, of);
  await peopleWrite(async (tx) => {
    if ((await tx.employeePhoto.deleteMany({ where: { employeeId: id } })).count) await log(tx, { id: v.userId, today: v.today }, "photo.remove", id, {});
  });
}

/** The photo, for whoever sees that person on today's chart, and for its owner; null to anyone else. Not logged: every list shows them. */
export async function photoFor(v: Viewer, id: string): Promise<Uint8Array | null> {
  if (!isId(id)) return null;
  const [p] = await prisma.$queryRaw<{ data: Uint8Array }[]>`
    SELECT f."data" FROM "EmployeePhoto" f JOIN employees_as_of(${v.today}::date) t ON t."id" = f."employeeId"
    WHERE f."employeeId" = ${id} AND (${id === v.employeeId} OR (t."status" IN ('active', 'notice') AND ${v.employed ? Prisma.sql`true` : lookedAfter(v)}))`;
  return p ? openBytes(p.data, purpose(id)) : null;
}

export const purgePhotos = (today: Day) =>
  prisma.$executeRaw`DELETE FROM "EmployeePhoto" f USING employees_as_of(${today}::date) t WHERE t."id" = f."employeeId" AND t."status" = 'left'`;
