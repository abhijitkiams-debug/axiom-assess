/** Documents with a request, such as a doctor's note: sealed, for the person and HR in scope, never the manager, gone a year after their leave year (BR-9). */
import { randomUUID } from "node:crypto";
import { isId } from "../access";
import { prisma } from "../db";
import type { Checked, FileType } from "../offers/files";
import { findPerson, inScope, type Viewer } from "../people/access";
import { Refused } from "../people/changes";
import { addDays, toDay } from "../people/fields";
import { openBytes, sealBytes } from "../secrets";
import { timelines } from "../time/timeline";
import { leaveYears, yearOf } from "./balance";
import { leaveWrite } from "./entries";

const MOST = 5, A_YEAR = 30;
const purpose = (id: string) => `leave-file:${id}`;

async function maySee(v: Viewer, employeeId: string): Promise<boolean> {
  if (employeeId === v.employeeId) return true;
  const p = v.scope && !v.selves.includes(employeeId) ? await findPerson(v, employeeId, "full") : null;
  return !!p && inScope(v.scope, p);
}

export async function addLeaveFile(v: Viewer, requestId: string, f: Checked): Promise<string> {
  const r = isId(requestId) ? await prisma.leaveRequest.findUnique({ where: { id: requestId }, select: { employeeId: true, toDay: true, state: true } }) : null;
  if (!r || !(await maySee(v, r.employeeId))) throw new Refused("That request was not found. Reload the page.");
  if (r.state !== "WAITING" && r.state !== "APPROVED") throw new Refused("This request is closed.");
  const p = (await timelines(prisma, [r.employeeId], v.today)).people.get(r.employeeId)!, day = toDay(r.toDay);
  const end = yearOf(leaveYears(p, day), day)?.to ?? day;
  const id = randomUUID(), deleteOn = new Date(addDays(end, 366));
  return leaveWrite([r.employeeId], async (tx) => {
    if ((await tx.leaveFile.count({ where: { requestId } })) >= MOST) throw new Refused(`A request can have up to ${MOST} documents.`);
    // Counting closed requests too, or asking and cancelling again would let in any number.
    if ((await tx.leaveFile.count({ where: { request: { employeeId: r.employeeId }, deleteOn } })) >= A_YEAR) throw new Refused(`There can be up to ${A_YEAR} documents a year. Ask HR to look at them.`);
    await tx.leaveFile.create({
      data: { id, requestId, name: f.name, type: f.type, size: f.size, sha256: f.sha256, data: new Uint8Array(sealBytes(f.bytes, purpose(id))), deleteOn, createdById: v.userId },
      select: { id: true },
    });
    await tx.auditLog.create({ data: { actorId: v.userId, action: "leave.file.add", entity: "leave-request", entityId: requestId, meta: { file: id, employeeId: r.employeeId } } });
    return id;
  });
}

/** The document, logged before it is handed over; null to anyone it isn't for. */
export async function openLeaveFile(v: Viewer, id: string): Promise<{ bytes: Uint8Array; type: FileType; name: string } | null> {
  const f = isId(id) ? await prisma.leaveFile.findUnique({ where: { id }, select: { requestId: true, name: true, type: true, request: { select: { employeeId: true } } } }) : null;
  if (!f || !(await maySee(v, f.request.employeeId))) return null;
  const { data } = await prisma.leaveFile.findUniqueOrThrow({ where: { id }, select: { data: true } });
  const bytes = openBytes(data, purpose(id));
  await prisma.auditLog.create({ data: { actorId: v.userId, action: "leave.file.open", entity: "leave-request", entityId: f.requestId, meta: { file: id, employeeId: f.request.employeeId } } });
  return { bytes, type: f.type as FileType, name: f.name };
}
