// field-hiring FR-A1, FR-A4, D1 (AC-1): a mandate made, changed, given to someone, held, lifted and cancelled; the list; and what the public never sees.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { switchField, setRequired } from "../../src/lib/field/lists";
import { assignMandates, cancelMandate, changeMandate, createMandate, holdMandate, listMandates, mandateFor, type MandateInput } from "../../src/lib/field/mandates";
import { jobFor, jobsToday } from "../../src/lib/openings/apply";
import { filled, holdOpening, setOpeningState } from "../../src/lib/openings/openings";
import { otherJobs } from "../../src/lib/openings/closing";
import { fieldBasics, offered, passed, someone } from "../helpers/field";
import { ACTOR, asHome, peopleDb, refused, TODAY } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
before(async () => { if (hasTestDb) { d = await peopleDb(); await fieldBasics(d.query); await asHome(async () => { await switchField(ACTOR, true); await setRequired(ACTOR, []); }); } });
after(async () => { await d?.close(); });
const HEMA = { id: "hema", role: "HR" } as const, RAVI = { id: "ravi", role: "RECRUITER" } as const, SARA = { id: "sara", role: "RECRUITER" } as const;
const x = (y: Partial<MandateInput> = {}): MandateInput => ({ kind: "FIELD", cityId: "mumbai", lenderId: "abank", places: 5, assigneeId: "ravi", openOn: "2026-12-10", targetOn: "2027-01-10", priority: "NORMAL", entityId: "acme", locationId: "pune", ...y });
const none = { q: "", status: "all", lender: "", state: "", assignee: "", kind: "", late: false, page: 1 } as const;
const list = async (u: typeof HEMA | typeof RAVI, f: object = {}) => (await listMandates(u as never, { ...none, ...f } as never, TODAY))!;
const opening = async (id: string) => (await prisma.mandate.findUniqueOrThrow({ where: { id }, include: { opening: { include: { drive: { include: { rounds: true } } } } } }));

test("a new mandate has its own number, is open, and has the role's two rounds; two made at once have two numbers", opts, () => asHome(async () => {
  const id = await createMandate(ACTOR, x());
  const m = await opening(id);
  assert.deepEqual([m.number, m.opening.state, m.opening.places, m.opening.drive.title, m.opening.drive.rounds.length], [1, "OPEN", 5, "Field officer, Mumbai (M-00001)", 2]);
  const both = await Promise.all([createMandate(ACTOR, x({ kind: "CALLING", cityId: "surat", assigneeId: "sara" })), createMandate(ACTOR, x({ priority: "HIGH", assigneeId: null }))]);
  assert.deepEqual((await Promise.all(both.map(opening))).map((m) => m.number).sort(), [2, 3]);
}));

test("what it can't be", opts, () => asHome(async () => {
  for (const [y, why] of [
    [{ cityId: "mh" }, /city/], [{ cityId: "nowhere" }, /city/], [{ lenderId: "mumbai" }, /lender/], [{ places: 0 }, /1 to 1,000/], [{ targetOn: "2026-12-09" }, /target/i], [{ openOn: "2026-12-26" }, /future/],
    [{ openOn: "yesterday" }, /date/], [{ priority: "URGENT" }, /priority/i], [{ assigneeId: "neha" }, /recruiter/i], [{ locationId: null }, /location/], [{ entityId: "pune" }, /entity/], [{ kind: "OTHER" }, /field officer/i],
  ] as const) await refused(createMandate(ACTOR, x(y as never)), why);
}));

test("changed: more places, another lender; an item off the list may stay where it is and isn't chosen anew", opts, () => asHome(async () => {
  const id = await createMandate(ACTOR, x({ lenderId: "bfin" }));
  await prisma.fieldItem.update({ where: { id: "bfin" }, data: { retiredOn: new Date(TODAY) } });
  await changeMandate(ACTOR, id, x({ lenderId: "bfin", places: 8, cityId: "surat" }));
  const m = await opening(id);
  assert.deepEqual([m.opening.places, m.cityId, m.opening.drive.title], [8, "surat", `Field officer, Surat (M-0000${m.number})`]);
  await refused(createMandate(ACTOR, x({ lenderId: "bfin" })), /lender/);
  await prisma.fieldItem.update({ where: { id: "bfin" }, data: { retiredOn: null } });
  await refused(changeMandate(ACTOR, id, x({ kind: "CALLING" })), /kind/);
  await cancelMandate(ACTOR, id, "Test over", false);
  await refused(changeMandate(ACTOR, id, x()), /cancelled/i);
}));

test("given to someone else, it moves at once", opts, () => asHome(async () => {
  const id = await createMandate(ACTOR, x());
  assert.ok(await mandateFor(RAVI as never, id, TODAY));
  assert.equal(await mandateFor(SARA as never, id, TODAY), null);
  assert.equal(await assignMandates(ACTOR, [id], "sara"), 1);
  assert.equal(await mandateFor(RAVI as never, id, TODAY), null);
  assert.ok(await mandateFor(SARA as never, id, TODAY));
  await refused(assignMandates(ACTOR, [id], "neha"), /recruiter/i);
  await prisma.user.update({ where: { id: "sara" }, data: { active: false } });
  await refused(assignMandates(ACTOR, [id], "sara"), /recruiter/i);
  await prisma.user.update({ where: { id: "sara" }, data: { active: true } });
}));

test("held and lifted, also from the job's own page, its clock stands still", opts, () => asHome(async () => {
  const id = await createMandate(ACTOR, x()), { openingId } = await opening(id);
  await holdMandate({ ...ACTOR, today: "2026-12-14" }, id, true);
  await refused(holdMandate(ACTOR, id, true), /already/);
  await setOpeningState({ ...ACTOR, today: "2026-12-16" }, openingId, "OPEN");
  await setOpeningState({ ...ACTOR, today: "2026-12-20" }, openingId, "PAUSED");
  assert.deepEqual((await opening(id)).holds, [{ from: "2026-12-14", to: "2026-12-16" }, { from: "2026-12-20", to: null }]);
  assert.deepEqual((await list(HEMA, { status: "HOLD" })).rows.map((r) => r.id), [id]);
  await holdMandate(ACTOR, id, false);
  assert.deepEqual((await opening(id)).holds, [{ from: "2026-12-14", to: "2026-12-16" }, { from: "2026-12-20", to: TODAY }]);
}));

test("cancelled with a reason; with people waiting, only once somebody says they are turned down too", opts, () => asHome(async () => {
  const id = await createMandate(ACTOR, x()), { opening: o } = await opening(id), k = o.driveId;
  await refused(cancelMandate(ACTOR, id, "  ", false), /why/i);
  const waits = await someoneIn(k, o.id), gone = await someoneIn(k, o.id, { stoppedAt: new Date(), stoppedById: "hema", reason: "SKILLS" });
  await refused(cancelMandate(ACTOR, id, "The lender took it back", false), /1 person/);
  await cancelMandate(ACTOR, id, "The lender took it back", true);
  const m = await opening(id), a = await prisma.application.findUniqueOrThrow({ where: { id: waits } });
  assert.deepEqual([m.opening.state, m.cancelWhy, a.reason, a.stopNote], ["CLOSED", "The lender took it back", "OTHER", "The mandate was cancelled"]);
  assert.equal((await prisma.application.findUniqueOrThrow({ where: { id: gone } })).reason, "SKILLS");
  assert.equal((await list(HEMA, { status: "CANCELLED" })).rows.some((r) => r.id === id), true);
  await refused(holdMandate(ACTOR, id, false), /cancelled/i);
}));
test("not cancelled while an offer HR wrote is under way, and nobody is turned down on the way", opts, () => asHome(async () => {
  const id = await createMandate(ACTOR, x()), { opening: o } = await opening(id), waits = await someoneIn(o.driveId, o.id);
  const who = await someone("none-", { openingId: o.id, moved: "2026-12-20T06:00:00Z" });
  await offered(o.driveId, who);
  await refused(cancelMandate(ACTOR, id, "Lost", true), new RegExp(`offer.*${who}`));
  assert.equal((await prisma.application.findUniqueOrThrow({ where: { id: waits } })).stoppedAt, null);
  assert.equal((await opening(id)).cancelWhy, null);
}));
const someoneIn = async (_k: string, openingId: string, y: object = {}) => {
  const id = `${await someone("none-", { ...y, openingId })}a`;
  return id;
};

test("the list: places, days, people by stage; each sees their own; the filters count together", opts, () => asHome(async () => {
  const id = await createMandate(ACTOR, x({ priority: "HIGH", places: 2, cityId: "surat", openOn: "2026-12-05", targetOn: "2026-12-20" })), m = await opening(id), k = m.opening.driveId;
  const app = { openingId: m.openingId }, rounds = m.opening.drive.rounds.sort((a, b) => a.order - b.order);
  await someone(k, app);
  const [one, done] = [await someone(k, { ...app, moved: "2026-12-22T06:00:00Z" }), await someone(k, { ...app, moved: "2026-12-22T06:00:00Z" })];
  for (const r of rounds) await passed(r.id, done, "2026-12-23T06:00:00Z");
  await offered(k, done, "2026-12-24T06:00:00Z");
  assert.ok(one);
  const row = (await list(RAVI)).rows.find((r) => r.id === id)!;
  assert.deepEqual([row.code, row.city, row.state, row.lender, row.places, row.filled, row.status, row.daysOpen, row.toTarget], [`M-0000${m.number}`, "Surat", "Gujarat", "A Bank", 2, 0, "OPEN", 20, -5]);
  assert.deepEqual(row.stages, { SOURCING: 1, ROUND: 1, PAPERS: 0, OFFER: 0, FIRST_VISIT: 1, DONE: 0, OUT: 0 });
  assert.equal((await list(HEMA)).rows[0].priority, "HIGH", "the urgent ones first");
  const ids = async (u: typeof HEMA | typeof RAVI, f: object) => (await list(u, f)).rows.map((r) => r.id);
  assert.ok((await ids(HEMA, { assignee: "none" })).length === 1);
  assert.ok(!(await ids(RAVI, { assignee: "sara" })).length, "a filter never widens");
  assert.deepEqual(await ids(HEMA, { q: row.code }), [id]);
  assert.deepEqual(await ids(HEMA, { state: "gj", kind: "FIELD", status: "OPEN", lender: "abank" }), [id]);
  assert.deepEqual(await ids(HEMA, { late: true }), [id], "past its target date");
  assert.equal(await listMandates({ id: "neha", role: "INTERVIEWER" } as never, none as never, TODAY), null);
}));

test("the public pages, referral links and other jobs never show a mandate; joining doesn't fill it", opts, () => asHome(async () => {
  const id = await createMandate(ACTOR, x({ places: 1 })), { openingId, opening: o } = await opening(id);
  await prisma.company.update({ where: { id: "home" }, data: { slug: "acme", name: "Acme" } });
  assert.deepEqual(await jobsToday(), []);
  assert.equal(await jobFor("acme", openingId), null);
  assert.deepEqual(await otherJobs("nobody"), []);
  await prisma.driveRound.updateMany({ where: { driveId: o.driveId }, data: { moves: "PLAN" } });
  await prisma.$transaction(async (tx) => { const held = await holdOpening(tx, openingId); assert.equal(filled({ ...held, drive: { ...held.drive, _count: { ...held.drive._count, offers: 1 } } }), false); });
}));
