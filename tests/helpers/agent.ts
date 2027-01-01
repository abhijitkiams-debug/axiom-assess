/** A small made-up company with something open in every kind the agent chases, on a Tuesday. Inside a company's lock (asHome) from `agentWorld` on. */
import { prisma } from "../../src/lib/db";
import { nameAnswerers, startAgent } from "../../src/lib/agent/setup";
import { MAY_WRITE, type Kind } from "../../src/lib/agent/words";
import type { SessionUser } from "../../src/lib/session";
import { dbStore } from "../../src/lib/settings";
import { addItem, record } from "../../src/lib/desks/assets";
import { putMember, saveDesk, saveKind } from "../../src/lib/desks/desks";
import { switchField } from "../../src/lib/field/lists";
import { sayYes } from "../../src/lib/field/papers";
import { setEmployeeAccess, viewerFor } from "../../src/lib/people/access";
import { setLeaving } from "../../src/lib/people/changes";
import { fieldBasics, mandate, offered, someone } from "./field";
import { chosen, papersOn, WORDS } from "./papers";
import { ACTOR, asHome, peopleDb, person } from "./people";

export const NOW = "2026-12-29", AGREED = `I agree. Acme ${MAY_WRITE}`;
export type World = Awaited<ReturnType<typeof agentWorld>>;

/** Everyone's account is their first name in small letters; `e` holds the records. Boss, then Meera, then Rahul, Dev, Ina and Gone. */
export async function agentWorld() {
  const d = await peopleDb(), e: Record<string, string> = {}, sql = d.query;
  await fieldBasics(sql);
  for (const [name, manager] of [["Boss", null], ["Meera", "boss"], ["Rahul", "meera"], ["Dev", "meera"], ["Ina", "meera"], ["Gone", "meera"]] as const) {
    const u = name.toLowerCase();
    e[u] = await person(name, { LOCATION: u === "rahul" ? "pune" : "blr", ...(manager && { MANAGER: e[manager] }) });
    await sql(`INSERT INTO "User"(id, name, role, "passwordHash", email) VALUES ('${u}', '${name}', '${u === "ina" ? "INTERVIEWER" : "EMPLOYEE"}', 'x', '${u}@example.test')`);
    await sql(`UPDATE "Employee" SET "userId" = '${u}' WHERE id = '${e[u]}'`);
  }
  for (const name of ["Asha", "Cara"]) await sql(`INSERT INTO "User"(id, name, role, "passwordHash") VALUES ('${name.toLowerCase()}', '${name}', 'CANDIDATE', 'x')`);
  // One policy, accepted by everyone but Rahul.
  await sql(`INSERT INTO "CompanyPolicy"(id, name) VALUES ('pol', 'Travel')`);
  await sql(`INSERT INTO "PolicyVersion"(id, "policyId", number, body, sha256, "startsOn", days, "publishedAt", "publishedById", "createdById", "updatedAt") VALUES ('pv', 'pol', 1, 'x', 'x', '2026-12-01', 14, now(), 'admin', 'admin', now())`);
  await sql(`INSERT INTO "PolicyAcceptance"(id, "versionId", "employeeId", "periodId", sha256, "acceptedOn", way) SELECT 'pa-' || id, 'pv', "employeeId", id, 'x', '2026-12-02', 'SIGNED_IN' FROM "EmploymentPeriod" WHERE "employeeId" <> '${e.rahul}'`);

  const ids = await asHome(async () => {
    await setEmployeeAccess(ACTOR, "hema", { everyone: true, entityIds: [], locationIds: [] });
    await switchField(ACTOR, true); await papersOn();
    const admin = await viewerFor({ id: "admin", role: "SUPER_ADMIN", email: null }, NOW);
    // Dev leads the desk. Rahul hasn't confirmed his laptop, Gone hasn't given hers back.
    const desk = await saveDesk(admin, null, { name: "IT", locationId: null, lettersWait: false });
    await putMember(admin, desk, e.dev, true); await putMember(admin, desk, e.ina, false);
    const kindId = await saveKind(admin, null, { deskId: desk, name: "Laptop", details: [] }), item: Record<string, string> = {};
    for (const who of ["rahul", "gone"]) { item[who] = await addItem(admin, { kindId, tag: `L-${who}`, details: {}, locationId: null, on: "2026-12-01" }); await record(admin, item[who], 1, "GIVEN", { on: "2026-12-21", holderId: e[who] }); }
    await sql(`ALTER TABLE "AssetEntry" DISABLE TRIGGER USER`); await sql(`UPDATE "AssetEntry" SET "createdAt" = '2026-12-21 06:00' WHERE step = 'GIVEN'`);
    await sql(`INSERT INTO "AssetEntry"(id, "assetId", seq, step, state, "holderId", "on", "createdById") VALUES ('held', '${item.gone}', 3, 'CONFIRMED', 'WITH', '${e.gone}', '2026-12-21', 'gone')`);
    // Gone left on the 24th, and can still sign in.
    await setLeaving(ACTOR, e.gone, (await prisma.employee.findUniqueOrThrow({ where: { id: e.gone } })).version, { noticeFrom: null, lastDay: "2026-12-24", reason: null });
    await sql(`UPDATE "User" SET active = true WHERE id = 'gone'`);
    await sql(`INSERT INTO "Exit"(id, "periodId", kind, state, "createdById", "confirmedById", "confirmedAt") SELECT 'x-gone', id, 'RESIGNED', 'CONFIRMED', 'gone', 'admin', now() FROM "EmploymentPeriod" WHERE "employeeId" = '${e.gone}'`);
    await sql(`INSERT INTO "ExitTask"(id, "exitId", name, owner, days, "deskId") VALUES ('x-hr', 'x-gone', 'Papers', 'HR', 0, NULL), ('x-man', 'x-gone', 'Hand over', 'MANAGER', 0, NULL), ('x-desk', 'x-gone', 'Close the email', 'DESK', 0, '${desk}')`);

    // Hema's job in Pune, past its last day. Asha joins on Thursday without her papers; her interview waits for both. Cara comes from a campus drive.
    await prisma.drive.create({ data: { id: "j1", title: "Clerk", roleId: "officer", status: "RUNNING", createdById: "hema", rounds: { create: { id: "j1r", order: 1, title: "Talk", kind: "INTERVIEW" } } } });
    await prisma.opening.create({ data: { id: "j1o", driveId: "j1", state: "OPEN", createdById: "hema", places: 2, description: "x", locationId: "pune", entityId: "acme", openedAt: new Date("2026-12-01"), lastDay: new Date("2026-12-28") } });
    await prisma.application.create({ data: { id: "ashaa", openingId: "j1o", name: "Asha", email: "asha@example.test", phone: "+91 98765 43210", source: "Our site", consentText: AGREED, consentAt: new Date(), movedAt: new Date("2026-12-02"), movedById: "hema", userId: "asha" } });
    await prisma.drive.create({ data: { id: "campus", title: "Campus", roleId: "officer", status: "RUNNING", createdById: "hema", rounds: { create: { id: "cr", order: 1, title: "Talk", kind: "INTERVIEW" } } } });
    await sql(`INSERT INTO "InterviewBooking"(id, "roundId", "studentId", "interviewerId", "startsAt", minutes, status, "createdById", "askedAt") VALUES ('held', 'j1r', 'asha', 'ina', '2099-01-01 10:00', 30, 'HELD', 'admin', '2026-12-28 06:00'), ('done', 'cr', 'cara', 'neha', '2026-12-22 06:00', 30, 'BOOKED', 'admin', NULL)`);
    const asha = await offered("j1", "asha", "2026-12-20T06:00:00Z"), cara = await offered("campus", "cara", "2026-12-20T06:00:00Z");
    await sql(`ALTER TABLE "Offer" DISABLE TRIGGER USER`); await sql(`ALTER TABLE "OfferVersion" DISABLE TRIGGER USER`);
    await sql(`UPDATE "OfferVersion" SET "managerId" = '${e.dev}' WHERE "offerId" = '${asha}'`);
    await sql(`UPDATE "Offer" SET state = 'SENT', "answerBy" = '2026-12-31' WHERE id = '${cara}'`); await sql(`UPDATE "OfferVersion" SET answer = NULL, "answeredAt" = NULL, "letterSha" = NULL, "signedId" = NULL, "recordedById" = NULL, "answerNote" = NULL WHERE "offerId" = '${cara}'`);
    await prisma.joining.create({ data: { id: "jn", offerId: asha, joinOn: new Date("2026-12-31"), documents: [{ id: "id", name: "Photo ID", required: true }] } });
    await sql(`INSERT INTO "JoiningTask"(id, "joiningId", name, owner, days, "ownerId", "deskId") VALUES ('j-hr', 'jn', 'File', 'HR', -5, NULL, NULL), ('j-man', 'jn', 'Welcome', 'MANAGER', -5, NULL, NULL), ('j-per', 'jn', 'Badge', 'PERSON', -5, '${e.rahul}', NULL), ('j-desk', 'jn', 'Laptop', 'DESK', -5, NULL, '${desk}')`);

    // Ravi's mandates: one past its date, one with somebody past a stage's time, one nobody can interview for, one with papers owed and running out.
    const late = await mandate({ targetOn: new Date("2026-12-22") }), slow = await mandate({ days: 1 }), stuck = await mandate(), stage = await someone(slow, { created: "2026-12-01T06:00:00Z" }), alone = await someone(stuck, { moved: "2026-12-02T06:00:00Z" });
    await prisma.driveRound.update({ where: { id: `${stuck}r1` }, data: { moves: "PLAN", interviewerIds: ["neha", "ina"] } });
    await prisma.interviewHours.create({ data: { userId: "ina", hours: [{ day: 1, from: 600, to: 660 }], most: 1 } });
    const vera = await chosen({ verification: true }, "2026-12-03T06:00:00Z");
    await sayYes(vera.me, vera.app, WORDS);
    await prisma.application.update({ where: { id: vera.app }, data: { consentText: AGREED } });
    await offered(vera.k, vera.who, "2026-12-04T06:00:00Z");
    await prisma.paper.create({ data: { applicationId: vera.app, askId: "licence", name: "l.jpg", type: "jpg", size: 1, sha256: "x", data: Buffer.from("x"), state: "ACCEPTED", addedById: vera.who, expiresOn: new Date("2027-01-10") } });
    return { desk, item, asha, cara, late, slow, stuck, stage, alone, vera };
  });
  return { ...d, e, ...ids };
}

export const at = (day: string, time = "09:00") => new Date(`${day}T${time}:00+05:30`);
export const HEMA = { id: "hema", role: "HR", name: "Hema", email: null } as unknown as SessionUser;
/** What the agent chases from now on. */
export const chase = (w: World, ...kinds: Kind[]) => w.query(`UPDATE "Setting" SET value = value || '{"kinds": ${JSON.stringify(kinds)}, "words": "${NOW}"}'::jsonb WHERE key = 'agent'`);
/** As if it had never run. */
export const afresh = async (w: World) => { await w.query(`DELETE FROM "AgentMessage"`); await w.query(`DELETE FROM "AgentAsk"`); await w.query(`DELETE FROM "Setting" WHERE key = 'agent.ran'`); };
/** The made-up company with the agent on: Hema answers for it, Asha Admin stands in. */
export async function agentOn(): Promise<World> {
  const w = await agentWorld();
  await w.query(`UPDATE "Company" SET name = 'Acme India', slug = 'acme' WHERE id = 'home'`);
  await asHome(async () => { await dbStore.set("platform", { baseUrl: "https://axiom.example" }); await nameAnswerers(ACTOR, "hema", "admin"); await startAgent(HEMA, NOW); });
  return w;
}
export const during = async (w: World, on: string, off: string, fn: () => Promise<void>) => { await w.query(on); try { await fn(); } finally { await w.query(off); } };
/** One whole day of approved leave. */
export const onLeave = async (w: World, who: string, day: string, fn: () => Promise<void>) => {
  await w.query(`INSERT INTO "LeaveType"(id, name, paid, private) VALUES ('rest', 'Rest', true, true) ON CONFLICT DO NOTHING`);
  await w.query(`INSERT INTO "LeaveRequest"(id, "employeeId", "typeId", "fromDay", "toDay", state, "createdById", "answeredById", "answeredAt") VALUES ('rest', '${w.e[who]}', 'rest', '${day}', '${day}', 'APPROVED', '${who}', 'admin', now())`);
  for (const p of [1, 2]) await w.query(`INSERT INTO "LeaveDay"(id, "requestId", "employeeId", "typeId", day, part) VALUES ('rest${p}', 'rest', '${w.e[who]}', 'rest', '${day}', ${p})`);
  try { await fn(); } finally { await w.query(`DELETE FROM "LeaveRequest" WHERE id = 'rest'`); }
};
