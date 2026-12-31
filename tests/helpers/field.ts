/** Made-up mandates and people in them. Inside a company's lock (asHome). */
import type { Prisma } from "@prisma/client";
import { prisma } from "../../src/lib/db";
import { storePay } from "../../src/lib/field/pay-parts";

process.env.AUTH_SECRET ??= "test-only-secret-0123456789-0123456789"; // what is sealed needs one

let n = 0;
/** What every mandate needs. */
export async function fieldBasics(query: (sql: string) => Promise<unknown>) {
  await query(`INSERT INTO "JobRole"(id, name) VALUES ('officer', 'Field officer')`);
  await query(`INSERT INTO "User"(id, name, role, "passwordHash", email) VALUES ('ravi', 'Ravi', 'RECRUITER', 'x', 'ravi@example.test'), ('sara', 'Sara', 'RECRUITER', 'x', 'sara@example.test'), ('hema', 'Hema', 'HR', 'x', 'hema@example.test'), ('neha', 'Neha', 'INTERVIEWER', 'x', 'neha@example.test')`);
  await query(`INSERT INTO "FieldItem"(id, kind, name, "parentId") VALUES ('mh', 'STATE', 'Maharashtra', NULL), ('gj', 'STATE', 'Gujarat', NULL), ('mumbai', 'CITY', 'Mumbai', 'mh'), ('surat', 'CITY', 'Surat', 'gj'), ('abank', 'LENDER', 'A Bank', NULL), ('bfin', 'LENDER', 'B Finance', NULL)`);
}
/** An open mandate of Ravi's in Mumbai with two interview rounds. Returns its opening's id; the rounds are `<k>r1` and `<k>r2`. */
export async function mandate(x: Partial<Prisma.MandateUncheckedCreateInput> & { state?: string; places?: number; days?: number | null } = {}) {
  const k = `m${++n}`, { state = "OPEN", places = 2, days = null, ...rest } = x;
  await prisma.drive.create({ data: { id: k, title: k, roleId: "officer", status: "RUNNING", createdById: "hema", rounds: { create: [1, 2].map((order) => ({ id: `${k}r${order}`, order, title: `Round ${order}`, kind: "INTERVIEW" as const, criteria: ["Skill"], proof: true, ...(order === 2 && { days }) })) } } });
  await prisma.opening.create({ data: { id: `${k}o`, driveId: k, state, createdById: "hema", places, description: "x", locationId: "pune", entityId: "acme", activeAt: new Date(), openedAt: new Date(), ...(state === "CLOSED" && { closedAt: new Date() }) } });
  await prisma.mandate.create({ data: { id: k, number: 1000 + n, openingId: `${k}o`, kind: "FIELD", cityId: "mumbai", lenderId: "abank", assigneeId: "ravi", openOn: new Date("2026-12-01"), targetOn: new Date("2027-01-31"), ...rest } });
  return k;
}
/** Someone in sourcing, or in the rounds since `moved`. Their account and their application share a name. */
export async function someone(k: string, x: { created?: string; moved?: string } & Partial<Prisma.ApplicationUncheckedCreateInput> = {}) {
  const id = `q${++n}`, { created = "2026-12-21T06:00:00Z", moved, ...rest } = x;
  if (moved) await prisma.user.create({ data: { id, name: id, role: "CANDIDATE", passwordHash: "x" } });
  await prisma.application.create({ data: { id: `${id}a`, openingId: `${k}o`, name: id, phone: `90000${String(n).padStart(5, "0")}`, email: `${id}@example.test`, source: "Recruiter", consentText: "x", consentAt: new Date(created), createdAt: new Date(created), ...(moved && { movedAt: new Date(moved), movedById: "hema", userId: id }), ...rest } });
  return id;
}
export const passed = (roundId: string, userId: string, at: string) => prisma.roundDecision.create({ data: { roundId, userId, decision: "PASS", decidedById: "hema", decidedAt: new Date(at) } });
/** An offer to someone in the rounds: a draft, or approved and, with `answered`, accepted on paper that day. Its salary is recorded, unless `paid` is false. */
export async function offered(k: string, userId: string, answered?: string, paid = true) {
  const { id } = await prisma.offer.create({ data: { candidateId: userId, driveId: k, state: "DRAFT", versions: { create: { number: 1, name: userId, title: "Field officer", entityId: "acme", locationId: "pune", employmentType: "PERMANENT", joinOn: new Date("2027-01-04"), editorIds: ["hema"] } } } });
  if (answered) {
    const { id: version } = await prisma.offerVersion.findFirstOrThrow({ where: { offerId: id } });
    if (paid) await prisma.$transaction((tx) => storePay(tx, version, { base: 15000, variable: 0, pf: null, tds: null, fee: null }));
    const file = async (kind: string) => (await prisma.offerFile.create({ data: { offerId: id, kind, name: "l.pdf", type: "pdf", size: 1, sha256: "x", data: Buffer.from("x"), createdById: "admin" } })).id;
    await prisma.offerVersion.updateMany({ where: { offerId: id }, data: { letterId: await file("LETTER"), submittedAt: new Date(answered), approvedById: "admin", approvedAt: new Date(answered) } });
    await prisma.offer.update({ where: { id }, data: { state: "SENT", answerBy: new Date("2027-01-31") } });
    await prisma.offerVersion.updateMany({ where: { offerId: id }, data: { answer: "PAPER", answeredAt: new Date(answered), letterSha: "x", signedId: await file("SIGNED"), recordedById: "admin", answerNote: "On paper" } });
    await prisma.offer.update({ where: { id }, data: { state: "ACCEPTED" } });
  }
  return id;
}
/** Accepted, and came that day: a record of their own, with their last day where they left. Returns the offer. */
export async function came(k: string, userId: string, joinedOn: string, lastDay: string | null = null) {
  const id = await offered(k, userId, "2026-12-01T06:00:00Z");
  await prisma.employee.create({ data: { id: `${userId}e`, number: userId, name: userId, candidateId: userId, periods: { create: { joinedOn: new Date(joinedOn), lastDay: lastDay && new Date(lastDay) } }, changes: { create: [{ field: "LEGAL_ENTITY", itemId: "acme" }, { field: "LOCATION", itemId: "pune" }].map((c) => ({ ...c, startsOn: new Date(joinedOn), reason: "Joined", createdById: "admin" }) as never) } } });
  await prisma.joining.create({ data: { offerId: id, joinOn: new Date(joinedOn) } });
  await prisma.offer.update({ where: { id }, data: { state: "JOINED", endedAt: new Date(joinedOn), employeeId: `${userId}e` } });
  return id;
}
