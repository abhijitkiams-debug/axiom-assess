// hr-home task 6: the figures and the funnel; every number is worked out from the rows it opens (FR-B4, FR-B5, AC-B1).
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { moves } from "../../src/lib/exit/numbers";
import { figureRows, figuresFor, funnel, funnelChoices, funnelRows, type Figure, type FigureKey } from "../../src/lib/home/figures";
import { numbersFor } from "../../src/lib/openings/numbers";
import { viewerFor, type Viewer } from "../../src/lib/people/access";
import { asHome, peopleDb, person } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
const NOW = "2027-06-01";
let d: Awaited<ReturnType<typeof peopleDb>>, admin: Viewer, pune: Viewer, none: Viewer;
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
const all = async (v: Viewer, f = {}) => new Map((await figuresFor(v, f)).map((x) => [x.key, x as Figure]));
const MONTHS = ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12", "2027-01", "2027-02", "2027-03", "2027-04", "2027-05", "2027-06"];

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await d.query(`INSERT INTO "JobRole"(id, name) VALUES ('acc', 'Bookkeeping')`);
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email) VALUES ('omar', 'Omar', 'HR', 'x', 'o@x.test'), ('pune', 'Pia', 'HR', 'x', 'p@x.test'), ('nohr', 'Nora', 'HR', 'x', 'n@x.test')`);
  await d.query(`INSERT INTO "EmployeeAccess"("userId", everyone, "entityIds", "locationIds", "grantedById", "updatedAt") VALUES ('pune', false, '{}', '{pune}', 'admin', now())`);
  await d.query(`ALTER TABLE "Offer" DISABLE TRIGGER USER`); await d.query(`ALTER TABLE "OfferVersion" DISABLE TRIGGER USER`);
  const job = async (id: string, at: [string, string], places: number, opened: string, closed: string | null, by: string, rounds: number) => {
    await d.query(`INSERT INTO "Drive"(id, title, "roleId", "createdById", status) VALUES ('d-${id}', 'Job ${id}', 'acc', '${by}', 'RUNNING')`);
    await d.query(`INSERT INTO "Opening"(id, description, "driveId", "entityId", "locationId", places, state, "openedAt", "closedAt", "createdById") VALUES ('${id}', 'Books.', 'd-${id}', '${at[0]}', '${at[1]}', ${places}, '${closed ? "CLOSED" : "OPEN"}', '${opened} 06:00', ${closed ? `'${closed} 06:00'` : "NULL"}, '${by}')`);
    for (let n = 1; n <= rounds; n++) await d.query(`INSERT INTO "DriveRound"(id, "driveId", "order", title, kind) VALUES ('${id}-r${n}', 'd-${id}', ${n}, 'Part ${n} of ${id}', 'INTERVIEW')`);
  };
  await job("j1", ["acme", "blr"], 3, "2027-03-10", null, "omar", 4);
  await job("j2", ["beta", "pune"], 1, "2027-05-01", null, "nohr", 1);
  await job("j3", ["acme", "blr"], 2, "2026-08-01", "2027-04-20", "omar", 0);
  await d.query(`INSERT INTO "Drive"(id, title, "roleId", "createdById", status) VALUES ('campus', 'Campus', 'acc', 'admin', 'RUNNING')`);
  const apply = async (id: string, to: string, x: { moved?: boolean; passed?: number; source?: string; same?: string } = {}) => {
    if (x.moved !== false) await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", "loginId") VALUES ('u-${id}', 'For ${id}', 'CANDIDATE', 'x', 'U-${id}')`);
    await d.query(`INSERT INTO "Application"(id, "openingId", name, email, source, "consentText", "consentAt", "createdAt", "userId", "movedAt", "movedById", "sameAsId") VALUES ('${id}', '${to}', 'For ${id}', '${id}@x.test', '${x.source ?? "Our site"}', 'yes', now(), '2027-03-11', ${x.moved === false ? "NULL, NULL, NULL" : `'u-${id}', now(), 'omar'`}, ${x.same ? `'${x.same}'` : "NULL"})`);
    for (let n = 1; n <= (x.passed ?? 0); n++) await d.query(`INSERT INTO "RoundDecision"("roundId", "userId", decision, "decidedById") VALUES ('${to}-r${n}', 'u-${id}', '${n % 2 ? "PASS" : "SHORTLISTED"}', 'omar')`);
  };
  await apply("o1", "j1", { passed: 4 }); await apply("o2", "j1", { passed: 4, source: "Referral" }); await apply("o3", "j1", { passed: 4 }); await apply("x", "j1", { passed: 2 });
  await apply("y", "j1", { moved: false }); await apply("z", "j1", { moved: false, same: "o1" });
  await apply("o4", "j2", { passed: 1 }); await apply("w", "j2"); await apply("o5", "j3");
  for (const c of ["o6", "o7"]) await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", "loginId") VALUES ('u-${c}', 'For ${c}', 'CANDIDATE', 'x', 'U-${c}')`);
  // People: one for years, one who left in May, and the three who joined through an offer.
  await person("Old"); const gone = await person("Gone", { LOCATION: "pune" });
  await d.query(`UPDATE "EmploymentPeriod" SET "lastDay" = '2027-05-14' WHERE "employeeId" = '${gone}'`);
  const offer = async (id: string, drive: string, state: string, at: [string, string], x: { yes?: string; joinOn?: string; no?: string; answerBy?: string } = {}) => {
    const who = state === "JOINED" ? await person(`For ${id}`, {}, x.joinOn) : null;
    await d.query(`INSERT INTO "Offer"(id, "candidateId", "driveId", state, "answerBy", "endedAt", "employeeId") VALUES ('${id}', 'u-${id}', '${drive}', '${state}', '${x.answerBy ?? "2027-06-20"}', ${who ? "now()" : x.no ? `'${x.no}'` : "NULL"}, ${who ? `'${who}'` : "NULL"})`);
    await d.query(`INSERT INTO "OfferFile"(id, "offerId", kind, name, type, size, sha256, data, "createdById") VALUES ('l-${id}', '${id}', 'LETTER', 'l.pdf', 'pdf', 1, 'x', 'x', 'admin'), ('s-${id}', '${id}', 'SIGNED', 's.pdf', 'pdf', 1, 'x', 'x', 'admin')`);
    await d.query(`INSERT INTO "OfferVersion"(id, "offerId", number, name, title, "entityId", "locationId", "employmentType", "joinOn", "letterId", "editorIds", "submittedAt", "approvedById", "approvedAt", answer, "answeredAt", "typedName", "letterSha", "signedId", "recordedById", "answerNote") VALUES
      ('v-${id}', '${id}', 1, 'For ${id}', 'Clerk', '${at[0]}', '${at[1]}', 'PERMANENT', '${x.joinOn ?? "2027-07-01"}', 'l-${id}', ARRAY['x'], now(), 'admin', now(), ${x.yes ? `'PAPER', '${x.yes}', NULL, 'x', 's-${id}', 'admin', 'On paper'` : "NULL, NULL, NULL, NULL, NULL, NULL, NULL"})`);
  };
  await offer("o1", "d-j1", "JOINED", ["acme", "blr"], { yes: "2027-03-30 06:00", joinOn: "2027-04-05" });
  await offer("o2", "d-j1", "ACCEPTED", ["acme", "blr"], { yes: "2027-03-31 20:00" }); // already April here
  await offer("o3", "d-j1", "DECLINED", ["acme", "blr"], { no: "2027-04-12 06:00" });
  await offer("o4", "d-j2", "SENT", ["beta", "pune"], { answerBy: "2027-05-20" }); // ran out, though nothing marked it yet
  await offer("o5", "d-j3", "JOINED", ["acme", "blr"], { yes: "2026-08-21 06:00", joinOn: "2026-09-01" });
  await offer("o6", "campus", "JOINED", ["acme", "blr"], { yes: "2027-05-05 06:00", joinOn: "2027-05-10" });
  await offer("o7", "campus", "SENT", ["acme", "blr"]); // still time to answer
  const as = (id: string, role: "SUPER_ADMIN" | "HR") => asHome(() => viewerFor({ id, role, email: null }, NOW));
  [admin, pune, none] = [await as("admin", "SUPER_ADMIN"), await as("pune", "HR"), await as("nohr", "HR")];
});
after(async () => { await d?.close(); });

t("each figure, now and in each of the last 12 months, as worked out by hand", async () => {
  const f = await all(admin), of = (k: FigureKey) => [f.get(k)!.value, f.get(k)!.months.map((m) => m.value)];
  assert.deepEqual(f.get("open")!.months.map((m) => m.month), MONTHS);
  const _ = null;
  assert.deepEqual(of("open"), ["3", [0, 2, 1, 1, 1, 1, 1, 1, 4, 2, 3, 3]]);
  assert.deepEqual(of("hired"), ["3", [0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 1, 0]]);
  assert.deepEqual(of("days"), ["20", [_, 20, _, _, _, _, _, _, 20, 21, _, _]]);
  assert.deepEqual(of("accepted"), ["67%", [_, 100, _, _, _, _, _, _, 100, 50, 50, _]]);
  assert.deepEqual(of("headcount"), ["4", [2, 2, 3, 3, 3, 3, 3, 3, 3, 4, 4, 4]]);
  assert.deepEqual(of("joined"), ["3", [0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 1, 0]]);
  assert.deepEqual(of("left"), ["1", [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0]]);
  assert.deepEqual(of("attrition"), ["33.3%", [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 25, 0]]);
});

t("the same numbers as the job's page and the Exits page", async () => {
  assert.equal((await numbersFor("j1")).days!.median, 20, "20 and 21 days: as the job's page rounds it");
  assert.equal((await all(admin, { location: "blr" })).get("days")!.value, "20");
  const m = await moves(admin, { from: "2026-07-01", to: NOW }), f = await all(admin);
  assert.deepEqual([f.get("headcount")!.value, f.get("joined")!.value, f.get("left")!.value, f.get("attrition")!.value], [String(m.end), String(m.joined.length), String(m.left.length), `${m.share}%`]);
});

t("a number is the length of its list, for every month and filter (AC-B1)", async () => {
  for (const f of [{}, { location: "pune" }, { entity: "beta" }, { location: "blr", entity: "acme" }]) {
    const figures = await all(admin, f);
    for (const key of ["hired", "headcount", "joined", "left"] as const) {
      assert.equal(String((await figureRows(admin, key, f)).length), figures.get(key)!.value, key);
      for (const m of figures.get(key)!.months) assert.equal((await figureRows(admin, key, f, m.month)).length, m.value, `${key} ${m.month}`);
    }
  }
  const open = await figureRows(admin, "open", {}, "2027-04"), yes = await figureRows(admin, "accepted", {}, "2027-04");
  assert.deepEqual(open.map((r) => [r.what, r.note]), [["Job j1", "2 of 3 places"]]);
  assert.deepEqual(yes.map((r) => [r.what, r.note, r.on]), [["For o2", "Yes", "2027-04-01"], ["For o3", "No", "2027-04-12"]]);
  assert.deepEqual((await figureRows(admin, "accepted", { location: "pune" })).map((r) => [r.what, r.note, r.on]), [["For o4", "Ran out", "2027-05-21"]]);
});

t("moves can be narrowed to a location, as it was on the day", async () => {
  assert.deepEqual((await moves(admin, { from: "2027-01-01", to: "2027-05-31", location: "pune" })).left.map((x) => x.name), ["Gone"]);
  assert.equal((await moves(admin, { from: "2027-01-01", to: "2027-05-31", location: "blr" })).left.length, 0);
});

t("whose: HR without employees gets what the jobs show; HR for one place gets that place", async () => {
  assert.deepEqual([...(await all(none)).keys()], ["open", "days"]);
  assert.deepEqual(await figureRows(none, "headcount", {}), []);
  const f = await all(pune);
  assert.deepEqual([f.get("headcount")!.value, f.get("left")!.value, f.get("hired")!.value, f.get("accepted")!.value], ["0", "1", "0", "0%"]);
});

t("nothing to work with is a dash, never a zero that looks like a result", async () => {
  const f = await all(admin, { department: "sales" });
  assert.deepEqual([f.get("days")!.value, f.get("accepted")!.value, f.get("attrition")!.value, f.get("open")!.value], ["–", "–", "–", "0"]);
});

t("the funnel over open jobs with one round and with four, by job, source and who made the job", async () => {
  const n = async (x = {}) => (await funnel(x)).map((s) => s.total);
  assert.deepEqual((await funnel({})).map((s) => [s.label, s.total]), [["Applied", 7], ["Moved forward", 6], ["Passed round 1", 5], ["Passed round 2", 4], ["Passed round 3", 3], ["Passed round 4", 3], ["Offered", 4], ["Accepted", 2], ["Joined", 1]]);
  assert.deepEqual(await n({ job: "j2" }), [2, 2, 1, 1, 0, 0]);
  assert.deepEqual((await n({ job: "j1" })), (await numbersFor("j1")).steps.map((s) => s.total), "as on the job's own page");
  assert.deepEqual(await n({ source: "Referral" }), [1, 1, 1, 1, 1, 1, 1, 1, 0]);
  assert.deepEqual(await n({ createdBy: "nohr" }), await n({ location: "pune" }));
  assert.deepEqual(await n({ department: "sales" }), [0, 0, 0, 0, 0], "no jobs, no rounds");
  for (const x of [{}, { job: "j1" }, { source: "Referral" }]) for (const s of await funnel(x)) assert.equal((await funnelRows(x, s.step, 1)).length, s.total, s.label);
  assert.deepEqual(await funnelRows({}, "nonsense", 1), []);
  assert.deepEqual(await funnelChoices(), { jobs: [{ id: "j1", name: "Job j1" }, { id: "j2", name: "Job j2" }], sources: ["Our site", "Referral"], creators: [{ id: "nohr", name: "Nora" }, { id: "omar", name: "Omar" }] });
});
