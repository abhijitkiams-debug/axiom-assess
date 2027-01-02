// experienced-candidates task 7: one list of students and experienced people, one row a person, and only whom the reader may see (FR-5, BR-5, AC-1, AC-5).
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { listCandidates, type Tab } from "../../src/lib/candidates/list";
import { addProspect } from "../../src/lib/candidates/prospects";
import { saveCompany } from "../../src/lib/company";
import { prisma, runAs } from "../../src/lib/db";
import type { Staff } from "../../src/lib/modules";
import { addByHand } from "../../src/lib/openings/apply";
import { moveIn } from "../../src/lib/openings/deciding";
import { saveOpening, setOpeningState } from "../../src/lib/openings/openings";
import { todayIn } from "../../src/lib/people/fields";
import type { SessionUser } from "../../src/lib/session";
import { peopleIn, sightOf } from "../../src/lib/sight";
import { ACTOR, asHome, peopleDb } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

process.env.SETTINGS_KEY ??= "test-only-settings-key-0123456789abcdef";
const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>, books = "", audit = "";
const actor = { ...ACTOR, today: todayIn("Asia/Kolkata") };
const hr = { id: "admin", role: "SUPER_ADMIN", collegeId: null } as SessionUser;
const made = (x: Partial<Staff>) => ({ id: "made", role: "STAFF", collegeId: null, staff: { role: "R", levels: { OPENINGS: "SEE", CANDIDATES: "SEE" }, ticks: [], organisations: [], openings: [], allMandates: false, ...x } }) as unknown as SessionUser;
const form = (x: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries({ source: "A friend", agreed: "yes", ...x })) f.set(k, v); return f; };
const names = async (u: SessionUser, tab: Tab, q = "") => (await asHome(() => listCandidates(u, { tab, q, page: 1 }))).rows.map((r) => r.name);

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await d.query(`INSERT INTO "JobRole"(id, name) VALUES ('acc', 'Bookkeeping')`);
  await d.query(`INSERT INTO "College"(id, name, code) VALUES ('north', 'North', 'NOR'), ('south', 'South', 'SOU')`);
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email, "collegeId", "rollNumber") VALUES ('s1', 'Nila North', 'CANDIDATE', 'x', 'nila@example.test', 'north', 'R1'), ('s2', 'Sami South', 'CANDIDATE', 'x', 'sami@example.test', 'south', 'R2')`);
  await asHome(async () => {
    await saveCompany(ACTOR, { name: "Acme India", slug: "acme" });
    const make = (title: string) => saveOpening(actor, null, { title, roleId: "acc", description: "Look after the books.", entityId: "acme", locationId: "pune", departmentId: "sales", employmentType: "PERMANENT", places: 5, lastDay: null });
    books = await make("Accountant"); audit = await make("Auditor");
    for (const id of [books, audit]) {
      await setOpeningState(actor, id, "OPEN");
      const { driveId } = await prisma.opening.findUniqueOrThrow({ where: { id } });
      await prisma.driveRound.create({ data: { driveId, order: 1, title: "Talk", kind: "INTERVIEW" } });
    }
    await addProspect(actor, form({ name: "Wait Ing", email: "wait@example.test", phone: "+91 98765 00001", years: "6.5", company: "Acme", noticeDays: "30" }));
    await addByHand(actor, books, form({ name: "Bo Oks", email: "bo@example.test", years: "3" }));
    for (const id of [books, audit]) await addByHand(actor, id, form({ name: "Two Jobs", email: id === books ? "two@example.test" : "TWO@example.test" }));
    for (const name of ["Fam One", "Fam Two"]) await addByHand(actor, audit, form({ name, email: "family@example.test" }));
    // In the rounds: one gets an account of their own, one is the student Sami.
    const inRounds = await addByHand(actor, audit, form({ name: "Ro Unds", email: "ro@example.test", company: "Globex" }));
    const sami = await addByHand(actor, books, form({ name: "Sami South", email: "sami@example.test" }));
    const moved = [...(await moveIn(actor, audit, [{ id: inRounds }])).failed, ...(await moveIn(actor, books, [{ id: sami, confirmedAccountId: "s2" }])).failed];
    assert.deepEqual(moved, []);
  });
});
after(async () => { await d?.close(); });

const EXPERIENCED = ["Bo Oks", "Fam One", "Fam Two", "Ro Unds", "Sami South", "Two Jobs", "Wait Ing"];

test("HR sees everyone once, students on one tab and experienced people on the other; a student in a job is on both", opts, async () => {
  assert.deepEqual(await names(hr, "all"), ["Bo Oks", "Fam One", "Fam Two", "Nila North", "Ro Unds", "Sami South", "Two Jobs", "Wait Ing"]);
  assert.deepEqual(await names(hr, "experienced"), EXPERIENCED);
});

test("each row says the facts, the jobs and the stage, or that there is no job yet", opts, async () => {
  const { rows, total } = await asHome(() => listCandidates(hr, { tab: "experienced", q: "", page: 1 }));
  assert.equal(total, EXPERIENCED.length);
  const by = (n: string) => rows.find((r) => r.name === n)!;
  const w = by("Wait Ing"), t = by("Two Jobs"), r = by("Ro Unds"), s = by("Sami South");
  assert.deepEqual([w.kind, w.href.startsWith("/console/candidates/waiting/"), w.facts.years, w.facts.company, w.facts.noticeDays, w.jobs], ["waiting", true, 6.5, "Acme", 30, []]);
  assert.deepEqual([t.kind, t.jobs.map((j) => [j.title, j.stage]).sort()], ["applied", [["Accountant", "RECEIVED"], ["Auditor", "RECEIVED"]]]);
  assert.deepEqual([r.kind, r.href, r.facts.company, r.jobs.map((j) => [j.title, j.stage])], ["account", `/console/candidates/${r.id}`, "Globex", [["Auditor", "IN_PROGRESS"]]]);
  assert.deepEqual([s.kind, s.id, s.student, s.jobs.map((j) => j.title)], ["account", "s2", true, ["Accountant"]]);
  assert.equal(r.student, false);
});

test("found by name, email, phone or roll number, as typed and not as a pattern", opts, async () => {
  for (const [q, who] of [["WAIT", ["Wait Ing"]], ["98765 00001", ["Wait Ing"]], ["two@", ["Two Jobs"]], ["r1", ["Nila North"]], ["%", []], ["_", []], ["nobody", []]] as const) assert.deepEqual(await names(hr, "all", q), who, q);
});

test("pages don't repeat or lose anybody", opts, async () => {
  const pages = await asHome(() => Promise.all([1, 2, 3, 4].map((page) => listCandidates(hr, { tab: "all", q: "", page, size: 3 }))));
  assert.deepEqual(pages.flatMap((p) => p.rows.map((r) => r.name)), await names(hr, "all"));
  assert.deepEqual(pages.map((p) => p.total), [8, 8, 8, 8]);
});

test("a role sees the experienced people of the jobs it was given, and nobody waiting without all of them (BR-5)", opts, async () => {
  assert.deepEqual(await names(made({ openings: [books] }), "experienced"), ["Bo Oks", "Sami South", "Two Jobs"]);
  assert.deepEqual((await asHome(() => listCandidates(made({ openings: [books] }), { tab: "experienced", q: "two", page: 1 }))).rows[0].jobs.map((j) => j.title), ["Accountant"], "nor that there is another job");
  assert.deepEqual(await names(made({ openings: [books], organisations: ["north"] }), "all"), ["Bo Oks", "Nila North", "Sami South", "Two Jobs"]);
  assert.deepEqual(await names(made({ openings: null }), "experienced"), EXPERIENCED);
  assert.deepEqual(await names(made({ openings: [], organisations: null }), "all"), ["Nila North", "Sami South"]);
  // A student of an organisation they don't have, in a job they don't have either: nowhere.
  assert.deepEqual(await names(made({ openings: [audit], organisations: ["north"] }), "all", "sami"), []);
});

test("without Openings, as an Organisation Admin, or in another company: none of them (AC-5)", opts, async () => {
  for (const u of [made({ openings: null, organisations: null, levels: { CANDIDATES: "MANAGE" } }), { ...hr, role: "COLLEGE_ADMIN", collegeId: "north" } as SessionUser, { ...hr, role: "VIEWER" } as SessionUser, { ...hr, role: "RECRUITER" } as SessionUser]) for (const tab of ["all", "experienced"] as const) assert.deepEqual(await names(u, tab), [], u.role);
  assert.deepEqual((await runAs("other", () => listCandidates(hr, { tab: "all", q: "", page: 1 }))).rows, []);
});

test("the accounts here are those the rest of the app lets the same reader reach", opts, async () => {
  for (const organisations of [null, [], ["north"], ["south"]]) for (const openings of [null, [], [books], [audit]]) {
    const u = made({ organisations, openings });
    const reached = await asHome(() => prisma.user.findMany({ where: { role: "CANDIDATE", AND: [peopleIn(sightOf(u))] }, select: { id: true } }));
    const shown = (await asHome(() => listCandidates(u, { tab: "all", q: "", page: 1 }))).rows.filter((r) => r.kind === "account");
    assert.deepEqual(shown.map((r) => r.id).sort(), reached.map((r) => r.id).sort(), JSON.stringify({ organisations, openings }));
  }
});

test("people of a mandate stay on the mandate's own page until they have an account", opts, async () => {
  await d.query(`INSERT INTO "FieldItem"(id, kind, name) VALUES ('st', 'STATE', 'Delhi'), ('len', 'LENDER', 'Bank') ON CONFLICT DO NOTHING`);
  await d.query(`INSERT INTO "FieldItem"(id, kind, name, "parentId") VALUES ('cty', 'CITY', 'Delhi', 'st') ON CONFLICT DO NOTHING`);
  await d.query(`INSERT INTO "Mandate"(id, number, "openingId", kind, "cityId", "lenderId", "openOn", "targetOn") VALUES ('man', 1, '${audit}', 'FIELD', 'cty', 'len', now(), now())`);
  assert.deepEqual(await names(hr, "experienced"), ["Bo Oks", "Ro Unds", "Sami South", "Two Jobs", "Wait Ing"]);
  assert.deepEqual(await names(made({ openings: null }), "experienced"), ["Bo Oks", "Sami South", "Two Jobs", "Wait Ing"]);
});

test("somebody with an account or waiting, who then applies, is still one row, on both tabs, with a link to each job (FR-5)", opts, async () => {
  const nila = await asHome(() => addByHand(actor, books, form({ name: "Nila North", email: "NILA@example.test", years: "2" }))), wait = await asHome(() => addByHand(actor, books, form({ name: "wait ing", email: "wait@example.test" })));
  const only = async (q: string, tab: Tab) => { const { rows, total } = await asHome(() => listCandidates(hr, { tab, q, page: 1 })); assert.deepEqual([rows.length, total], [1, 1], `${q} ${tab}`); return rows[0]; };
  for (const tab of ["all", "experienced"] as const) {
    const n = await only("nila", tab), w = await only("wait@", tab);
    assert.deepEqual([n.kind, n.id, n.student, n.facts.years, n.jobs.map((j) => [j.title, j.stage, j.href])], ["account", "s1", true, 2, [["Accountant", "RECEIVED", `/console/openings/${books}/${nila}`]]]);
    assert.deepEqual([w.kind, w.facts.years, w.jobs.map((j) => j.href)], ["waiting", 6.5, [`/console/openings/${books}/${wait}`]]);
  }
  assert.equal((await only("r1", "all")).jobs.length, 1, "found by what only the account has, with the job all the same");
  assert.deepEqual(await names(made({ openings: [], organisations: ["north"] }), "experienced", "nila"), [], "a job they can't see says nothing");
});

test("a fresher says so, waiting or in a job (apply-page FR-9)", opts, async () => {
  const fresh = async (q: string) => (await asHome(() => listCandidates(hr, { tab: "all", q, page: 1 }))).rows[0].fresher;
  assert.deepEqual([await fresh("two jobs"), await fresh("wait@")], [false, false]);
  await d.query(`UPDATE "Prospect" SET kind = 'FRESHER' WHERE name = 'Wait Ing'`);
  await d.query(`UPDATE "Application" SET kind = 'FRESHER' WHERE name = 'Two Jobs'`);
  await d.query(`UPDATE "Application" SET kind = 'EXPERIENCED' WHERE name = 'Bo Oks'`);
  assert.deepEqual([await fresh("two jobs"), await fresh("wait@"), await fresh("bo oks")], [true, true, false]);
});
