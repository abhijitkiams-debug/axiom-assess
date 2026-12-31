// field-hiring task 15 (FR-A12): each number against its list; by recruiter, agency, lender and state; a recruiter sees only their own.
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { CUTS, fieldFigures, figureList, STEPS } from "../../src/lib/field/figures";
import { recordVisit, replace } from "../../src/lib/field/visits";
import { viewerFor } from "../../src/lib/people/access";
import { came, fieldBasics, mandate, offered, passed, someone } from "../helpers/field";
import { asHome, peopleDb } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
const NOW = "2027-02-10", HEMA = { id: "hema", role: "HR" as const }, RAVI = { id: "ravi", role: "RECRUITER" as const }, SARA = { id: "sara", role: "RECRUITER" as const };
let d: Awaited<ReturnType<typeof peopleDb>>;
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));

/** Ravi: A Bank in Mumbai. Sara: B Finance in Surat. */
let a = "", b = "", late = "";
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await fieldBasics(d.query);
  await d.query(`INSERT INTO "Setting"(key, value, "updatedAt") VALUES ('field.on', 'true', now())`);
  await d.query(`INSERT INTO "FieldItem"(id, kind, name) VALUES ('hands', 'AGENCY', 'Hands Agency')`);
  await asHome(async () => {
    const v = await viewerFor({ id: "admin", role: "SUPER_ADMIN", email: null }, NOW);
    a = await mandate({ places: 3, targetOn: new Date("2027-03-01") }); // open since 1 December: 71 days
    b = await mandate({ places: 3, assigneeId: "sara", lenderId: "bfin", cityId: "surat", openOn: new Date("2027-02-01"), targetOn: new Date("2027-03-01") });
    late = await mandate({ openOn: new Date("2027-01-15"), targetOn: new Date("2027-02-09") });
    await mandate({ state: "CLOSED" });
    await mandate({ state: "PAUSED" });
    const add = async (k: string, by: string, agencyId: string | null, x: Parameters<typeof someone>[1] = {}) => { const who = await someone(k, x); await prisma.fieldDetail.create({ data: { applicationId: `${who}a`, broughtById: by, agencyId } }); return who; };
    const ready = async (k: string, by: string, agencyId: string | null = null) => { const who = await add(k, by, agencyId, { moved: "2026-12-22T06:00:00Z" }); for (const r of [1, 2]) await passed(`${k}r${r}`, who, "2026-12-23T06:00:00Z"); return who; };
    await add(a, "ravi", null); // sourcing
    await add(a, "ravi", "hands", { moved: "2026-12-22T06:00:00Z" }); // round 1
    await offered(a, await ready(a, "ravi"), "2027-01-02T06:00:00Z"); // accepted, not joined
    const visited = await ready(a, "ravi", "hands"), gone = await ready(a, "hema"), hers = await ready(b, "sara");
    await came(a, visited, "2027-01-04"); await recordVisit(v, `${visited}a`, { on: "2027-01-05", caseNumber: "1" });
    await came(a, gone, "2027-01-04", "2027-01-10"); await recordVisit(v, `${gone}a`, { on: "2027-01-05", caseNumber: "2" }); await replace(v, `${gone}a`);
    await came(b, hers, "2027-01-04"); await recordVisit(v, `${hers}a`, { on: "2027-01-05", caseNumber: "3" });
    await add(b, "sara", null, { created: "2026-01-20T06:00:00Z" }); // longer ago than a year
    await add(b, "sara", null, { created: "2026-02-10T19:00:00Z" }); // 11 February here: within it
  });
});
after(async () => { await d?.close(); });

const table = (f: NonNullable<Awaited<ReturnType<typeof fieldFigures>>>, cut: (typeof CUTS)[number]) => f.conversion[cut].map((r) => [r.name, r.added, r.accepted, r.visited]);

t("the figures of a made-up year, worked out by hand", async () => {
  const f = (await fieldFigures(HEMA, NOW))!;
  assert.deepEqual(f.stages.map((s) => [s.stage, s.n]), [["SOURCING", 3], ["ROUND", 1], ["OFFER", 0], ["FIRST_VISIT", 1], ["DONE", 2]]);
  assert.deepEqual(f.ages.map((x) => x.n), [1, 1, 0, 1], "9, 26 and 71 days; not the one on hold, not the cancelled one");
  assert.equal(f.pastTarget, 1);
  assert.deepEqual(table(f, "recruiter"), [["Ravi", 4, 2, 1], ["Sara", 2, 1, 1], ["Hema", 1, 1, 1]], "whoever left after a first visit still made one");
  assert.deepEqual(table(f, "agency"), [["No agency", 5, 3, 2], ["Hands Agency", 2, 1, 1]]);
  assert.deepEqual(table(f, "lender"), [["A Bank", 5, 3, 2], ["B Finance", 2, 1, 1]]);
  assert.deepEqual(table(f, "state"), [["Maharashtra", 5, 3, 2], ["Gujarat", 2, 1, 1]]);
});

t("each number equals its list, for HR and for each recruiter; a recruiter's hold only their own mandates", async () => {
  for (const u of [HEMA, RAVI, SARA]) {
    const f = (await fieldFigures(u, NOW))!, all: [string, number][] = [
      ...f.stages.map((s): [string, number] => [`stage:${s.stage}`, s.n]), ...f.ages.map((x, i): [string, number] => [`age:${i}`, x.n]), ["late", f.pastTarget],
      ...CUTS.flatMap((cut) => f.conversion[cut].flatMap((r) => STEPS.map((step): [string, number] => [`${cut}:${step}:${r.id ?? "none"}`, r[step]]))),
    ];
    for (const [key, n] of all) {
      const list = await figureList(u, NOW, key, 1);
      assert.ok(list, key);
      assert.deepEqual([list.total, list.rows.length, new Set(list.rows.map((r) => r.id)).size], [n, n, n], `${u.id} ${key}`);
      const theirs = { hema: [a, b, late], ravi: [a, late], sara: [b] }[u.id]!;
      for (const r of list.rows) assert.ok(theirs.some((k) => r.href.startsWith(`/console/mandates/${k}`)), `${u.id} ${key} ${r.href}`);
    }
  }
  const his = (await fieldFigures(RAVI, NOW))!;
  assert.deepEqual([table(his, "lender"), table(his, "recruiter")], [[["A Bank", 5, 3, 2]], [["Ravi", 4, 2, 1], ["Hema", 1, 1, 1]]]);
  assert.equal(await figureList(RAVI, NOW, "lender:added:bfin", 1), null, "asked for by hand, not even its name is given away");
});

t("nobody else, and nothing made up in the address", async () => {
  assert.equal(await fieldFigures({ id: "neha", role: "INTERVIEWER" }, NOW), null);
  assert.equal(await figureList({ id: "neha", role: "INTERVIEWER" }, NOW, "late", 1), null);
  for (const key of ["", "stage:OUT", "stage:x", "age:9", "age:-1", "lender:added", "lender:nope:abank", "constructor:added:none", "x"]) assert.equal(await figureList(HEMA, NOW, key, 1), null, key);
});

t("open means one thing: a mandate with every place filled leaves the stages and the ages alike", async () => {
  const at = async () => { const f = (await fieldFigures(SARA, NOW))!; return [f.stages.reduce((n, s) => n + s.n, 0), f.ages.reduce((n, x) => n + x.n, 0)]; };
  assert.deepEqual(await at(), [3, 1]);
  await prisma.opening.update({ where: { id: `${b}o` }, data: { places: 1 } });
  assert.deepEqual(await at(), [0, 0]);
  await prisma.opening.update({ where: { id: `${b}o` }, data: { places: 3 } });
});
