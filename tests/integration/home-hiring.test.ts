// hr-home task 4: what is open in hiring and joining, who has it, and what is late (FR-B1, FR-B6, D5, AC-B1, AC-B2).
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { homeFor, homeViewer, linesFor, rowsOf, type LineKey, type Places, oldest } from "../../src/lib/home/lines";
import { setLimits, homeLimits } from "../../src/lib/home/limits";
import { MODULE_KEYS, type Staff } from "../../src/lib/modules";
import { viewerFor, type Viewer } from "../../src/lib/people/access";
import { asHome, peopleDb, person } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
const NOW = "2027-06-01"; // a Tuesday
let d: Awaited<ReturnType<typeof peopleDb>>, admin: Viewer, omar: Viewer, pune: Viewer, none: Viewer;
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
const ids = async (v: Viewer, key: LineKey, f: Places = {}) => (await rowsOf(v, key, f)).map((r) => r.id);
const late = async (v: Viewer, key: LineKey, f: Places = {}) => (await rowsOf(v, key, f)).filter((r) => r.late).map((r) => [r.id, r.lateBy]);

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await d.query(`INSERT INTO "JobRole"(id, name) VALUES ('acc', 'Bookkeeping')`);
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email) VALUES ('omar', 'Omar', 'HR', 'x', 'o@x.test'), ('pune', 'Pia', 'HR', 'x', 'p@x.test'), ('nohr', 'Nora', 'HR', 'x', 'n@x.test'), ('int', 'Ina', 'INTERVIEWER', 'x', 'i@x.test')`);
  await d.query(`INSERT INTO "EmployeeAccess"("userId", everyone, "entityIds", "locationIds", "grantedById", "updatedAt") VALUES ('omar', true, '{}', '{}', 'admin', now()), ('pune', false, '{}', '{pune}', 'admin', now())`);
  await d.query(`INSERT INTO "Holiday"(id, "locationId", day, name) VALUES ('h1', 'pune', '2027-05-28', 'Made-up day')`);
  const job = async (id: string, state: string, where: [string, string, string], places: number, lastDay: string | null, by: string) => {
    await d.query(`INSERT INTO "Drive"(id, title, "roleId", "createdById", status) VALUES ('d-${id}', 'Job ${id}', 'acc', '${by}', 'RUNNING')`);
    await d.query(`INSERT INTO "Opening"(id, description, "driveId", "entityId", "locationId", "departmentId", places, "lastDay", state, "openedAt", "closedAt", "createdById") VALUES ('${id}', 'Books.', 'd-${id}', '${where[0]}', '${where[1]}', '${where[2]}', ${places}, ${lastDay ? `'${lastDay}'` : "NULL"}, '${state}', ${state === "DRAFT" ? "NULL" : "'2027-05-03 06:00'"}, ${state === "CLOSED" ? "'2027-05-20'" : "NULL"}, '${by}')`);
  };
  await job("j1", "OPEN", ["acme", "blr", "risk"], 2, null, "omar");
  await job("j2", "OPEN", ["beta", "pune", "sales"], 1, "2027-05-31", "nohr");
  await job("j3", "PAUSED", ["acme", "blr", "risk"], 1, "2027-06-01", "omar");
  await job("full", "OPEN", ["acme", "blr", "risk"], 1, null, "omar");
  await job("draft", "DRAFT", ["acme", "blr", "risk"], 1, null, "omar");
  await job("closed", "CLOSED", ["acme", "blr", "risk"], 1, null, "omar");
  const apply = (id: string, to: string, at: string, more = "") => d.query(`INSERT INTO "Application"(id, "openingId", name, email, source, "consentText", "consentAt", "createdAt"${more && `, ${more.split("=")[0]}`}) VALUES ('${id}', '${to}', '${id}', '${id}@x.test', 'Our site', 'yes', now(), '${at}'${more && `, ${more.split("=")[1]}`})`);
  await apply("a1", "j1", "2027-05-24 06:00"); // Monday: six working days ago
  await apply("a2", "j1", "2027-05-25 06:00");
  await apply("a3", "j1", "2027-05-24 19:00"); // already Tuesday here
  await apply("moved", "j1", "2027-05-01", `"movedAt","movedById"=now(),'admin'`); await apply("stopped", "j1", "2027-05-01", `"stoppedAt","stoppedById",reason=now(),'admin','OTHER'`); await apply("withdrew", "j1", "2027-05-01", `"withdrawnAt"=now()`);
  await apply("same", "j1", "2027-05-01", `"sameAsId"='a1'`);
  await apply("b1", "j2", "2027-05-20 06:00"); // eight working days, less Pune's holiday

  // Interviews: one of a job, one of a campus drive, one scored, one cancelled, one still to come.
  await d.query(`INSERT INTO "Drive"(id, title, "roleId", "createdById", status) VALUES ('campus', 'Campus', 'acc', 'admin', 'RUNNING')`);
  await d.query(`INSERT INTO "DriveRound"(id, "driveId", "order", title, kind) VALUES ('r1', 'd-j2', 1, 'Talk', 'INTERVIEW'), ('rc', 'campus', 1, 'Talk', 'INTERVIEW')`);
  for (const [id, round, at, status] of [["iv", "r1", "2026-06-01", "BOOKED"], ["ivc", "rc", "2026-06-02", "BOOKED"], ["scored", "r1", "2026-06-01", "DONE"], ["off", "r1", "2026-06-01", "CANCELLED"], ["next", "r1", "2099-06-01", "BOOKED"]]) {
    await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", "loginId") VALUES ('c-${id}', 'Cand ${id}', 'CANDIDATE', 'x', 'C-${id}')`);
    await d.query(`INSERT INTO "InterviewBooking"(id, "roundId", "studentId", "interviewerId", "startsAt", minutes, status, "createdById") VALUES ('${id}', '${round}', 'c-${id}', 'int', '${at} 10:00', 30, '${status}', 'admin')`);
  }
  await d.query(`INSERT INTO "Scorecard"("bookingId", ratings, recommendation, "updatedAt") VALUES ('scored', '{}', 'HIRE', now())`);

  // Offers. The database holds their rules; what matters here is state, place, dates and who prepared it.
  await d.query(`ALTER TABLE "Offer" DISABLE TRIGGER USER`); await d.query(`ALTER TABLE "OfferVersion" DISABLE TRIGGER USER`);
  const joined = await person("Ana Joined");
  const offer = async (id: string, state: string, at: [string, string], x: { by?: string; submitted?: string; answerBy?: string; drive?: string } = {}) => {
    const done = ["SENT", "ACCEPTED", "JOINED"].includes(state), yes = ["ACCEPTED", "JOINED"].includes(state);
    await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", "loginId") VALUES ('u-${id}', 'For ${id}', 'CANDIDATE', 'x', 'U-${id}')`);
    await d.query(`INSERT INTO "Offer"(id, "candidateId", "driveId", state, "answerBy", "employeeId", "endedAt") VALUES ('${id}', 'u-${id}', ${x.drive ? `'${x.drive}'` : "NULL"}, '${state}', '${x.answerBy ?? "2027-06-10"}', ${state === "JOINED" ? `'${joined}', now()` : "NULL, NULL"})`);
    await d.query(`INSERT INTO "OfferFile"(id, "offerId", kind, name, type, size, sha256, data, "createdById") VALUES ('l-${id}', '${id}', 'LETTER', 'l.pdf', 'pdf', 1, 'x', 'x', 'admin'), ('s-${id}', '${id}', 'SIGNED', 's.pdf', 'pdf', 1, 'x', 'x', 'admin')`);
    await d.query(`INSERT INTO "OfferVersion"(id, "offerId", number, name, title, "entityId", "locationId", "employmentType", "joinOn", "letterId", "editorIds", "submittedAt", "approvedById", "approvedAt", answer, "answeredAt", "typedName", "letterSha", "signedId", "recordedById", "answerNote") VALUES
      ('v-${id}', '${id}', 1, 'For ${id}', 'Clerk', '${at[0]}', '${at[1]}', 'PERMANENT', '2027-06-07', 'l-${id}', ARRAY['${x.by ?? "nohr"}'], '${x.submitted ?? "2027-05-20"}', ${done ? "'admin', '2027-05-21'" : "NULL, NULL"}, ${yes ? `'PAPER', '2027-05-25', NULL, 'x', 's-${id}', 'admin', 'On paper'` : "NULL, NULL, NULL, NULL, NULL, NULL, NULL"})`);
  };
  await offer("byomar", "WAITING", ["acme", "blr"], { by: "omar", submitted: "2027-05-27 06:00" }); // Thursday: Friday, Monday, Tuesday
  await offer("bypia", "WAITING", ["acme", "pune"], { by: "pune", submitted: "2027-05-28 06:00" });
  await offer("draft", "DRAFT", ["acme", "blr"]);
  await offer("asked", "SENT", ["acme", "blr"], { answerBy: "2027-06-01" }); await offer("ran", "SENT", ["beta", "pune"], { answerBy: "2027-05-29" });
  await offer("filled", "JOINED", ["acme", "blr"], { drive: "d-full" });
  // Joining: near without documents, far without documents, complete, and one HR sent back.
  const DOCS = JSON.stringify([{ id: "id", name: "Photo ID", required: true }, { id: "deg", name: "Degree", required: true }, { id: "old", name: "Relieving letter", required: false }]);
  for (const [id, at, joinOn, hold] of [["near", "blr", "2027-06-04", null], ["far", "pune", "2027-06-30", "Waiting for a check"], ["ready", "blr", "2027-06-02", "Asked to wait"], ["again", "blr", "2027-06-30", null]] as const) {
    await offer(id, "ACCEPTED", ["acme", at]);
    await d.query(`INSERT INTO "Joining"(id, "offerId", "joinOn", documents, hold) VALUES ('j-${id}', '${id}', '${joinOn}', '${DOCS}', ${hold ? `'${hold}'` : "NULL"})`);
  }
  const file = (id: string, offerId: string, doc: string, review: string) => d.query(`INSERT INTO "OfferFile"(id, "offerId", kind, name, type, size, sha256, data, "createdById", "documentId", review, "reviewReason") VALUES ('${id}', '${offerId}', 'DOCUMENT', 'x.pdf', 'pdf', 1, 'x', 'x', 'admin', '${doc}', '${review}', ${review === "AGAIN" ? "'Blurred'" : "NULL"})`);
  await file("f1", "ready", "id", "WAITING"); await file("f2", "ready", "deg", "ACCEPTED"); await file("f3", "again", "id", "ACCEPTED"); await file("f4", "again", "deg", "AGAIN");
  await d.query(`INSERT INTO "JoiningTask"(id, "joiningId", name, owner, days, "doneAt", "doneById") VALUES ('t1', 'j-near', 'Prepare the laptop', 'HR', -5, NULL, NULL), ('t2', 'j-near', 'Welcome', 'MANAGER', 0, NULL, NULL), ('t3', 'j-near', 'Desk', 'HR', -5, now(), 'admin')`);
  // Set, lifted and set again; and one whose reason was changed while it stood.
  const log = (n: number, id: string, what: string, at: string) => d.query(`INSERT INTO "AuditLog"(id, "actorId", action, entity, "entityId", meta, "createdAt") VALUES ('l${n}', 'admin', 'offer.hold', 'offer', '${id}', '{"what":"${what}"}', '${at}')`);
  await log(1, "far", "set", "2027-04-01"); await log(2, "far", "lifted", "2027-04-05"); await log(3, "far", "set", "2027-05-27 06:00");
  await log(4, "ready", "set", "2027-05-10 06:00"); await log(5, "ready", "set", "2027-05-31");
  const as = (id: string, role: "SUPER_ADMIN" | "HR") => asHome(() => viewerFor({ id, role, email: null }, NOW));
  [admin, omar, pune, none] = [await as("admin", "SUPER_ADMIN"), await as("omar", "HR"), await as("pune", "HR"), await as("nohr", "HR")];
});
after(async () => { await d?.close(); });

t("applicants nobody answered, late after five working days of the job's own place", async () => {
  assert.deepEqual(await ids(admin, "applicants"), ["b1", "a1", "a2", "a3"], "late first, oldest first within it");
  assert.deepEqual(await late(admin, "applicants"), [["b1", 2], ["a1", 1]]);
  const [first] = await rowsOf(admin, "applicants", { entity: "acme" });
  assert.deepEqual([first.what, first.detail, first.who, first.since, first.href], ["a1", "Job j1", "Omar", "2027-05-24", "/console/openings/j1/a1"]);
});

t("every filter narrows a line, alone and together", async () => {
  for (const [f, want] of [[{ entity: "beta" }, ["b1"]], [{ location: "blr" }, ["a1", "a2", "a3"]], [{ department: "sales" }, ["b1"]], [{ entity: "acme", location: "pune" }, []]] as [Places, string[]][]) assert.deepEqual(await ids(admin, "applicants", f), want);
  assert.deepEqual(await ids(admin, "unanswered", { location: "pune" }), ["ran"]);
  assert.deepEqual(await ids(admin, "documents", { location: "pune" }), ["far"]);
});

t("an interview without a scorecard waits for its interviewer; a campus one has no place to filter by", async () => {
  assert.deepEqual(await ids(admin, "scorecards"), ["iv", "ivc"]);
  assert.deepEqual(await ids(admin, "scorecards", { location: "pune" }), ["iv"]);
  const [r] = await rowsOf(admin, "scorecards", {});
  assert.deepEqual([r.what, r.who, r.since, r.late, r.href], ["Cand iv", "Ina", "2026-06-01", true, "/console/interviews/iv"]);
});

t("a job with places to fill is late the day after its last day to apply; a full one isn't there", async () => {
  assert.deepEqual((await ids(admin, "jobs")).sort(), ["j1", "j2", "j3"]);
  assert.deepEqual(await late(admin, "jobs"), [["j2", 1]]);
  assert.match((await rowsOf(admin, "jobs", { entity: "beta" }))[0].detail!, /1 of 1/);
});

t("an offer to approve is never the reader's own work, and an unanswered one is late past its date", async () => {
  assert.deepEqual(await ids(admin, "approvals"), ["byomar", "bypia"]);
  assert.deepEqual(await ids(omar, "approvals"), ["bypia"]);
  assert.deepEqual(await ids(pune, "approvals"), [], "Pia prepared the only one in their place");
  const o = await person("Omar", {}, "2023-01-01", "o@x.test");
  await d.query(`INSERT INTO "Application"(id, "openingId", name, email, source, "consentText", "consentAt", "movedAt", "movedById", "userId", "referredById") VALUES ('ref', 'closed', 'For bypia', 'r@x.test', 'Referral', 'yes', now(), now(), 'admin', 'u-bypia', '${o}')`);
  assert.deepEqual(await ids(omar, "approvals"), [], "nobody approves the offer of someone they referred");
  await d.query(`DELETE FROM "Application" WHERE id = 'ref'`); await d.query(`DELETE FROM "Employee" WHERE id = '${o}'`);
  assert.deepEqual(await late(admin, "approvals"), [["byomar", 1]]);
  assert.deepEqual(await late(admin, "unanswered"), [["ran", 3]]);
});

t("documents: near the joining date is late; one sent back counts as missing; one to check doesn't", async () => {
  assert.deepEqual((await ids(admin, "documents")).sort(), ["again", "far", "near"]);
  assert.deepEqual((await rowsOf(admin, "documents", {})).filter((r) => r.late).map((r) => r.id), ["near"]);
  assert.deepEqual((await rowsOf(admin, "documents", {})).map((r) => r.detail), ["2 documents missing", "1 document missing", "2 documents missing"]);
});

t("joining tasks go by their date, with whoever has them", async () => {
  assert.deepEqual((await rowsOf(admin, "joining", {})).map((r) => [r.id, r.who, r.since, r.late, r.lateBy]), [["t1", "HR", "2027-05-30", true, 2], ["t2", "Their manager", "2027-06-04", false, 0]]);
});

t("a hold counts from when it was last set, not from a change of its reason", async () => {
  assert.deepEqual((await rowsOf(admin, "holds", {})).map((r) => [r.id, r.since, r.late]), [["ready", "2027-05-10", true], ["far", "2027-05-27", false]]);
});

t("HR without employees sees the jobs only; HR for one place sees that place's offers", async () => {
  assert.deepEqual(linesFor(none).map((l) => l.key), ["mandates", "ungiven", "stages", "exceptions", "papers", "verifications", "expiring", "takenback", "applicants", "rounds", "nobody", "times", "scorecards", "jobs"]);
  assert.deepEqual(await ids(none, "unanswered"), [], "asked for by its name, it is empty");
  assert.deepEqual(await ids(pune, "unanswered"), ["ran"]);
  assert.deepEqual(await ids(pune, "applicants"), await ids(admin, "applicants"), "every HR user sees all jobs today");
});

t("the page counts the same rows, and leaves out a line with nothing", async () => {
  for (const f of [{}, { location: "pune" }, { entity: "acme", department: "risk" }] as Places[]) {
    const all = await homeFor(admin, f);
    for (const { line, rows } of all) assert.deepEqual(rows, await rowsOf(admin, line.key, f), line.key);
    assert.ok(all.every((x) => x.rows!.length > 0));
  }
});

t("a changed limit counts from the next look", async () => {
  const was = await homeLimits();
  await setLimits({ id: "admin" }, { ...was, applicants: 0 });
  assert.equal((await late(admin, "applicants")).length, 4);
  await setLimits({ id: "admin" }, was);
});

t("someone who joins in half a year is not late with their documents, however long the limit", async () => {
  await setLimits({ id: "admin" }, { ...(await homeLimits()), documents: 60 });
  await d.query(`UPDATE "Joining" SET "joinOn" = '2027-12-01' WHERE id = 'j-far'`);
  assert.deepEqual((await rowsOf(admin, "documents", {})).filter((r) => r.id === "far").map((r) => r.late), [false]);
});

t("a line says how old its oldest item is, or when the first one comes (FR-B1)", async () => {
  const at = (...days: string[]) => oldest(days.map((since) => ({ since })), "2027-06-01");
  assert.equal(at("2027-05-31", "2027-05-03", "2027-06-09"), "Oldest: 3 May 2027");
  assert.equal(at("2027-06-01"), "Oldest: today");
  assert.equal(at("2027-06-20", "2027-06-09"), "First: 9 Jun 2027");
});

/** What a company-made role is told (roles-and-users, ADR-016 D3): only its modules, only whom it reaches, never what it may not answer. */
t("a company-made role sees what waits in its modules and within its reach, and nothing else", async () => {
  const made = async (levels: Staff["levels"], more: Partial<Staff> = {}) => homeViewer({ id: "omar", role: "STAFF", email: null, staff: { role: "Made", levels, ticks: [], organisations: [], openings: [], allMandates: false, ...more } }, NOW);
  const every = Object.fromEntries(MODULE_KEYS.map((m) => [m, "MANAGE"])) as Staff["levels"];
  assert.deepEqual(linesFor(await made({})), []);
  const all = linesFor(await made(every)).map((l) => l.key);
  for (const no of ["exceptions", "approvals", "leave", "fixes", "resignations", "papers", "verifications", "expiring", "takenback"]) assert.ok(!all.includes(no as LineKey), no);
  assert.ok(linesFor(await made(every, { ticks: ["PAPERS"] })).some((l) => l.key === "papers"));
  assert.deepEqual(linesFor(await made({ OPENINGS: "SEE" })).map((l) => l.key), ["applicants", "rounds", "nobody", "times", "jobs"]);

  const keys = ["applicants", "jobs", "scorecards"] as const, hr = Object.fromEntries(await Promise.all(keys.map(async (k) => [k, await ids(admin, k)])));
  const some = async (v: Viewer) => Object.fromEntries(await Promise.all(keys.map(async (k) => [k, await ids(v, k)])));
  const hires: Staff["levels"] = { OPENINGS: "MANAGE", CAMPUS: "MANAGE", INTERVIEWS: "SEE" };
  assert.deepEqual(await some(await made(hires)), { applicants: [], jobs: [], scorecards: [] }, "nothing given yet");
  assert.deepEqual(await some(await made(hires, { openings: ["j2"] })), { applicants: ["b1"], jobs: ["j2"], scorecards: ["iv"] });
  assert.deepEqual(await some(await made(hires, { openings: null, organisations: null })), hr);
  // A campus interview goes by the person's organisation.
  await d.query(`INSERT INTO "College"(id, name, code) VALUES ('north', 'North', 'N'), ('south', 'South', 'S')`);
  await d.query(`INSERT INTO "DriveCollege"("driveId", "collegeId") VALUES ('campus', 'north'), ('campus', 'south')`);
  await d.query(`UPDATE "User" SET "collegeId" = 'north' WHERE id = 'c-ivc'`);
  assert.deepEqual((await some(await made(hires, { organisations: ["north"] }))).scorecards, ["ivc"]);
  assert.deepEqual((await some(await made(hires, { organisations: ["south"] }))).scorecards, []);
  assert.deepEqual((await some(await made({ ...hires, CAMPUS: undefined }, { organisations: ["north"] }))).scorecards, [], "without the module the drive isn't theirs");
  assert.deepEqual(await ids(await made(every, { openings: null }), "approvals"), []);
});
