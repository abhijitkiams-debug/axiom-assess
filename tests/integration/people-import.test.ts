// hrms-foundation release 6: moving in (AC-B5, B11 to B15, FR-B13, B16 to B24). Module: src/lib/people/import.ts. All people are made up.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { hasTestDb } from "../helpers/test-db";
import { ACTOR, asHome, peopleDb, person, refused, TODAY } from "../helpers/people";
import { viewerFor, type Viewer } from "../../src/lib/people/access";
import { changeValues, correctChange, editDetails, rehire, savePrivate, setLeaving, undoChange } from "../../src/lib/people/changes";
import { cancelImport, confirmImport, loadImport, markChecked, matchImport, matchView, previewImport, purgeImports, saveWords, startImport, undoImport, wordsView } from "../../src/lib/people/import";
import { exportPeople } from "../../src/lib/people/export";
import type { FileKind, Target } from "../../src/lib/people/import-read";
import type { Words } from "../../src/lib/people/import-plan";
import { runAs } from "../../src/lib/db";
import { open } from "../../src/lib/secrets";

process.env.AUTH_SECRET = "test-secret-test-secret-test-secret-1234";
const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>, v: Viewer;
const me = () => asHome(() => viewerFor({ id: "admin", role: "SUPER_ADMIN", email: "asha@example.test" }, TODAY));
before(async () => { if (hasTestDb) { d = await peopleDb(); v = await me(); } });
after(() => d?.close());

const HEAD = "Employee Number,Employee Name,Work Email,Date Of Joining,Legal Entity,Location,Department,Worker Type,Reporting Manager Employee Number";
const file = (rows: string[], head = HEAD) => Buffer.from([head, ...rows].join("\n"));

type How = { head?: string; words?: Words; kind?: FileKind; order?: "dmy" | "mdy" };
/** Upload and match, the way the screens do it, taking every suggestion. */
const matched = (rows: string[], x: How = {}) => asHome(async () => {
  const id = await startImport(ACTOR, file(rows, x.head), "people.csv", x.kind ?? "PEOPLE");
  const m = await matchView(id);
  await matchImport(ACTOR, id, { sheet: m.sheet, row: m.row, columns: m.columns as (Target | null)[], order: x.order ?? null, same: {} });
  return id;
});
async function upTo(rows: string[], x: How = {}) {
  const id = await matched(rows, x);
  return asHome(async () => { await saveWords(ACTOR, id, x.words ?? {}); return { id, p: await previewImport(v, id) }; });
}
const save = (id: string, digest: string, take: string[] = []) => asHome(() => confirmImport(v, ACTOR, id, { digest, take }));
async function moveIn(rows: string[], x: How = {}) {
  const r = await upTo(rows, x);
  await save(r.id, r.p.digest);
  return r;
}
const asOf = async (number: string, day = TODAY) => (await d.query<Record<string, unknown>>(`SELECT t.*, t."joinedOn"::text, t."lastDay"::text, m.number AS boss FROM employees_as_of('${day}') t LEFT JOIN "Employee" m ON m.id = t."managerId" WHERE t.number = '${number}'`))[0];
const employee = async (number: string) => (await d.query<{ id: string; version: number; knownFrom: string | null }>(`SELECT id, version, "knownFrom"::text FROM "Employee" WHERE number = '${number}'`))[0];
const count = async (sql: string) => Number((await d.query<{ n: bigint }>(`SELECT count(*) AS n FROM ${sql}`))[0].n);
const everything = () => d.query(`SELECT to_jsonb(e) - 'version' - 'updatedAt' AS j FROM "Employee" e UNION ALL SELECT to_jsonb(p) FROM "EmploymentPeriod" p UNION ALL SELECT to_jsonb(p) - 'updatedAt' FROM "EmployeePrivate" p UNION ALL SELECT to_jsonb(o) FROM "OrgItem" o ORDER BY 1`);

test("a file comes in: numbers kept, managers found lower in the file, and nobody gets a sign-in", opts, async () => {
  const users = await count(`"User"`);
  const { id, p } = await upTo([
    "0042,Priya Nair,priya@example.test,2023-06-12,Acme India,Bengaluru,Risk,Permanent,A1",
    "A1,Meera Rao,meera@example.test,2020-01-01,acme india,Pune,Sales,Full Time,",
    "A2,Arun Shah,arun@example.test,2027-02-01,Acme India,Pune,Risk,Intern,meera@example.test",
  ]);
  assert.deepEqual(p.lines.map((l) => [l.number, l.state]), [["0042", "new"], ["A1", "new"], ["A2", "new"]]);
  assert.equal(await count(`"Employee"`), 0, "nothing is saved by looking");
  await save(id, p.digest);
  const priya = await asOf("0042");
  assert.deepEqual([priya.name, priya.boss, priya.locationId, priya.departmentId, priya.employmentType, priya.joinedOn, priya.status], ["Priya Nair", "A1", "blr", "risk", "PERMANENT", "2023-06-12", "active"]);
  assert.equal((await asOf("A2")).status, "joining");
  assert.equal(await count(`"User"`), users);
  assert.equal(await count(`"EmailLog"`), 0);
  assert.equal(await count(`"AuditLog" WHERE action = 'employee.import'`), 3);
});

test("before the import, their work is not known here; editing them still works (AC-B12)", opts, async () => {
  const before = await asOf("0042", "2024-01-01");
  assert.deepEqual([before.status, before.locationId, before.managerId], ["active", null, null]);
  const { id, version, knownFrom } = await employee("0042");
  assert.equal(knownFrom, TODAY);
  const [name, workEmail] = ["Priya Nair", "priya@example.test"];
  await asHome(() => changeValues(ACTOR, id, version, { values: { LOCATION: "pune" }, startsOn: "2027-01-10", reason: "Move" }));
  const [planned] = await d.query<{ id: string }>(`SELECT id FROM "EmploymentChange" WHERE "employeeId" = '${id}' AND "startsOn" = '2027-01-10'`);
  await asHome(() => undoChange(ACTOR, id, version + 1, planned.id));
  // They turn out to have left before the import, or to have joined just before it: the first known day moves with it.
  await asHome(() => setLeaving(ACTOR, id, version + 2, { noticeFrom: null, lastDay: "2026-12-01", reason: "Left" }));
  assert.deepEqual([(await asOf("0042")).status, (await asOf("0042")).locationId], ["left", "blr"]);
  await asHome(() => setLeaving(ACTOR, id, version + 3, { noticeFrom: null, lastDay: null, reason: null }));
  await asHome(() => editDetails(ACTOR, id, version + 4, { name, workEmail, joinedOn: "2026-12-20" }));
  assert.equal((await asOf("0042")).locationId, "blr");
  await asHome(() => editDetails(ACTOR, id, version + 5, { name, workEmail, joinedOn: "2023-06-12" }));
  assert.equal((await asOf("0042", "2024-01-01")).locationId, null, "still not known, not guessed");
});

test("1,000 people with 20 bad rows: exactly those 20 are flagged, and undo removes everyone (AC-B5)", opts, async () => {
  const was = await everything();
  const rows = Array.from({ length: 1000 }, (_, i) => `K${i},Person ${i},k${i}@example.test,2022-03-01,Acme India,Pune,Risk,Permanent,${i < 100 ? (i ? "K0" : "") : `K${i % 90}`}`);
  const END = "2022-03-01,Acme India,Pune,Risk,Permanent,K1";
  const bad: Record<number, string> = {
    200: `K200,,k200@example.test,${END}`, 201: "K201,B,k201@example.test,soon,Acme India,Pune,Risk,Permanent,K1", 202: "K202,B,k202@example.test,,Acme India,Pune,Risk,Permanent,K1",
    203: "K203,B,k203@example.test,2022-03-01,,Pune,Risk,Permanent,K1", 204: "K204,B,k204@example.test,2022-03-01,Acme India,,Risk,Permanent,K1",
    205: "K205,B,k205@example.test,2022-03-01,Acme India,Pune,Risk,,K1", 206: "K206,B,k206@example.test,2022-03-01,Acme India,Pune,Nowhere,Permanent,K1",
    207: "K207,B,k207@example.test,2022-03-01,Acme India,Pune,Risk,Odd,K1", 208: `K208,B,k208@example.test,${END.replace("K1", "K99999")}`,
    209: `K209,B,not-an-email,${END}`, 210: `K210,B,k210@example.test,${END.replace("K1", "K210")}`, 211: `,B,k211@example.test,${END}`,
    212: `K212,B,k212@example.test,${END.replace("K1", "K213")}`, 213: `K213,B,k213@example.test,${END.replace("K1", "K212")}`,
    214: `K214,B,k214@example.test,${END}`, 215: `k214,C,k215@example.test,${END.replace("Acme India", "Beta Services")}`,
    216: `K216,B,k217@example.test,${END}`, 217: `K217,C,K217@example.test,${END}`, 218: `=K218,B,k218@example.test,${END}`, 219: `K219,${"x".repeat(130)},k219@example.test,${END}`,
  };
  for (const [i, r] of Object.entries(bad)) rows[Number(i)] = r;
  const t = Date.now();
  const { id, p } = await upTo(rows);
  assert.ok(Date.now() - t < 30_000, "preview within 30 seconds (AC-B10)");
  const flagged = p.lines.filter((l) => l.state === "problem");
  assert.deepEqual(flagged.map((l) => l.row - 2), Object.keys(bad).map(Number), JSON.stringify(flagged.filter((l) => !bad[l.row - 2]).slice(0, 5)));
  assert.ok(flagged.every((l) => l.why.length > 0));
  await save(id, p.digest);
  assert.equal(await count(`"Employee" WHERE number LIKE 'K%'`), 980);
  await asHome(() => undoImport(v, ACTOR, id));
  assert.deepEqual(await everything(), was);
  assert.equal((await asHome(() => loadImport(id)))?.status, "UNDONE");
});

test("the same file again changes nothing; a newer one changes only what differs, never what was changed here (AC-B11)", opts, async () => {
  const rows = ["R1,Rita Sen,rita@example.test,2021-01-01,Acme India,Pune,Risk,Permanent,", "R2,Ravi Das,ravi@example.test,2021-01-01,Acme India,Pune,Risk,Permanent,R1", "R3,Rohan Pal,rohan@example.test,2021-01-01,Acme India,Pune,Risk,Permanent,R1"];
  await moveIn(rows);
  const was = await everything();
  const again = await moveIn(rows);
  assert.deepEqual([...new Set(again.p.lines.map((l) => l.state))], ["same"]);
  assert.deepEqual(await everything(), was);

  const [ravi, rita] = [await employee("R2"), await employee("R1")];
  const [row] = await d.query<{ id: string }>(`SELECT id FROM "EmploymentChange" WHERE "employeeId" = '${ravi.id}' AND field = 'DEPARTMENT'`);
  await asHome(() => correctChange(ACTOR, ravi.id, ravi.version, row.id, { value: "sales", startsOn: TODAY, reason: "He is in Sales" }));
  await asHome(() => editDetails(ACTOR, rita.id, rita.version, { name: "Rita Sen-Roy", workEmail: "rita@example.test", joinedOn: "2021-01-01" }));
  // The old system still says Rita Sen, and Risk for Ravi: ours stay. Rohan moved there, so he moves here.
  const moved = rows[2].replace("Pune", "Bengaluru");
  const newer = await upTo([rows[0], rows[1], moved]);
  assert.deepEqual(newer.p.lines.map((l) => l.state), ["same", "same", "changed"]);
  assert.deepEqual(newer.p.lines[2].changes.map((c) => [c.label, c.from, c.to, c.ask]), [["Location", "Pune", "Bengaluru", false]]);
  assert.ok(newer.p.missing.some((m) => m.number === "A1"), "whoever is not in the file is listed");
  await save(newer.id, newer.p.digest);
  assert.deepEqual([(await asOf("R1")).name, (await asOf("R2")).departmentId, (await asOf("R3")).locationId], ["Rita Sen-Roy", "sales", "blr"]);
  assert.equal((await asOf("A1")).status, "active", "never removed");

  // Changed in both places: asked, and left as it is here unless HR says otherwise.
  const asked = await upTo([rows[0].replace("Rita Sen", "Rita S"), rows[1], moved]);
  assert.deepEqual(asked.p.lines[0].changes.map((c) => [c.label, c.from, c.to, c.ask]), [["Full name", "Rita Sen-Roy", "Rita S", true]]);
  await save(asked.id, asked.p.digest);
  assert.equal((await asOf("R1")).name, "Rita Sen-Roy");
  const third = await upTo([rows[0].replace("Rita Sen", "Rita Roy"), rows[1], moved]);
  assert.ok(third.p.lines[0].changes[0].ask);
  await save(third.id, third.p.digest, [third.p.lines[0].changes[0].id]);
  assert.equal((await asOf("R1")).name, "Rita Roy");
  await asHome(() => undoImport(v, ACTOR, third.id));
  assert.equal((await asOf("R1")).name, "Rita Sen-Roy", "undoing an update puts back what was there");
});

test("undo puts back every kind of change, and stops once a record is changed", opts, async () => {
  const head = `${HEAD},Last Working Day,Mobile`;
  const row = (x: Record<string, string> = {}) => ["U1", "Uma Das", "uma@example.test", x.joined ?? "2021-01-01", "Acme India", x.place ?? "Pune", "Risk", "Permanent", "", x.last ?? "", x.phone ?? "111"].join(",");
  await moveIn([row()], { head });
  const was = await everything();
  const counting = () => d.query(`SELECT field::text, "itemId", "managerId", "employmentType"::text, "startsOn"::text, reason FROM "EmploymentChange" c JOIN "Employee" e ON e.id = c."employeeId" WHERE e.number = 'U1' AND c.current ORDER BY 1, 5`);
  const history = await counting();
  const { id } = await moveIn([row({ joined: "2021-02-01", place: "Bengaluru", last: "2026-12-10", phone: "222" })], { head });
  assert.deepEqual([(await asOf("U1")).status, (await asOf("U1")).locationId, (await asOf("U1")).joinedOn], ["left", "blr", "2021-02-01"]);
  await asHome(() => undoImport(v, ACTOR, id));
  assert.deepEqual(await everything(), was);
  assert.deepEqual(await counting(), history);

  const { id: next } = await moveIn([row({ place: "Bengaluru" })], { head });
  const uma = await employee("U1");
  await asHome(() => savePrivate(ACTOR, uma.id, uma.version, { personalEmail: null, phone: "333", birthDate: null, address: null, emergencyName: null, emergencyPhone: null }));
  await refused(asHome(() => undoImport(v, ACTOR, next)), /changed since/);
});

test("undo stops once an exit was opened, or a probation worked on, for someone it added; a probation nobody touched goes with them (time-and-exit)", opts, async () => {
  const { id } = await moveIn(["X1,Xavi Pal,xavi@example.test,2021-01-01,Acme India,Pune,Risk,Permanent,"]);
  const [{ id: period }] = await d.query<{ id: string }>(`SELECT p.id FROM "EmploymentPeriod" p JOIN "Employee" e ON e.id = p."employeeId" WHERE e.number = 'X1'`);
  const undo = () => asHome(() => undoImport(v, ACTOR, id));
  await d.query(`INSERT INTO "Exit"(id, "periodId", kind, "createdById") VALUES ('x-exit', '${period}', 'RETIRED', 'admin')`);
  await refused(undo(), /probation or an exit/);
  await d.query(`DELETE FROM "Exit" WHERE id = 'x-exit'`);
  await d.query(`INSERT INTO "Probation"(id, "periodId", "endsOn", view, "viewById", "viewAt") VALUES ('x-prob', '${period}', '2027-01-01', 'CONFIRM', 'admin', now())`);
  await refused(undo(), /probation or an exit/);
  await d.query(`UPDATE "Probation" SET view = NULL, "viewById" = NULL, "viewAt" = NULL WHERE id = 'x-prob'`);
  await undo();
  assert.equal(await count(`"Employee" WHERE number = 'X1'`) + await count(`"Probation" WHERE id = 'x-prob'`), 0);
});

test("someone who left and joined again gets a second period", opts, async () => {
  const head = `${HEAD},Last Working Day`;
  await moveIn(["B1,Bala Rao,,2020-01-01,Acme India,Pune,Risk,Permanent,,2022-05-31"], { head });
  assert.equal((await asOf("B1")).status, "left");
  await moveIn(["B1,Bala Rao,,2024-07-01,Acme India,Bengaluru,Risk,Permanent,,"], { head });
  assert.equal(await count(`"EmploymentPeriod" p JOIN "Employee" e ON e.id = p."employeeId" WHERE e.number = 'B1'`), 2);
  assert.deepEqual([(await asOf("B1")).status, (await asOf("B1")).locationId], ["active", "blr"]);
});

test("words: the old system's are matched to ours, missing items are created only when asked, and it is remembered", opts, async () => {
  const rows = ["W1,Wasim Ali,,2021-01-01,Acme India,Blr,Field Ops,Perm,"];
  const id = await matched(rows);
  const words = await asHome(() => wordsView(id));
  assert.deepEqual(words.filter((w) => !w.value).map((w) => [w.field, w.word]), [["LOCATION", "Blr"], ["DEPARTMENT", "Field Ops"]]);
  const chosen = (w: Words) => asHome(async () => { await saveWords(ACTOR, id, w); return previewImport(v, id); });
  assert.match((await chosen({})).lines[0].why.join(" "), /Location “Blr” is not set up here.*Department “Field Ops” is not set up here/);
  const p = await chosen({ LOCATION: { blr: "blr" }, DEPARTMENT: { "field ops": "new" } });
  assert.deepEqual(p.creates.map((c) => [c.kind, c.name]), [["DEPARTMENT", "Field Ops"]]);
  await save(id, p.digest);
  assert.equal(await count(`"OrgItem" WHERE name = 'Field Ops'`), 1);
  const next = await upTo([...rows, "W2,Waris Ali,,2021-01-01,Acme India,BLR,Field Ops,Perm,W1"]);
  assert.deepEqual(next.p.lines.map((l) => l.state), ["same", "new"], "Blr is remembered");
  await asHome(() => cancelImport(ACTOR, next.id));
  await asHome(() => undoImport(v, ACTOR, id));
  assert.equal(await count(`"OrgItem" WHERE name = 'Field Ops'`), 0, "what it created goes with it");
});

test("salary, bank and PAN: named, skipped, and found nowhere afterwards (AC-B13)", opts, async () => {
  const secret = ["987654321", "50100234567890", "ABCDE1234F"];
  const logged: string[] = [];
  const real = { log: console.log, warn: console.warn, error: console.error };
  for (const k of ["log", "warn", "error"] as const) console[k] = (...a: unknown[]) => { logged.push(a.join(" ")); };
  try {
    const id = await asHome(() => startImport(ACTOR, file([`S1,Sana Iqbal,,2021-01-01,Acme India,Pune,Risk,Permanent,,${secret.join(",")}`], `${HEAD},Annual CTC,Bank Account No,PAN`), "people.csv", "PEOPLE"));
    const m = await asHome(() => matchView(id));
    assert.ok(!JSON.stringify(m).includes(secret[0]), "not even shown as an example");
    await asHome(() => matchImport(ACTOR, id, { sheet: m.sheet, row: m.row, columns: m.columns as (Target | null)[], order: null, same: {} }));
    const [{ file: kept }] = await d.query<{ file: Uint8Array }>(`SELECT file FROM "ImportBatch" WHERE id = '${id}'`);
    const text = JSON.stringify(open(Buffer.from(kept).toString(), `import:${id}`));
    assert.ok(text.includes("Sana Iqbal"));
    for (const s of secret) assert.ok(!text.includes(s), "the stored file no longer has it");
    await asHome(async () => {
      await saveWords(ACTOR, id, {});
      const p = await previewImport(v, id);
      assert.deepEqual(p.skipped, ["Annual CTC", "Bank Account No", "PAN"]);
      await confirmImport(v, ACTOR, id, { digest: p.digest, take: [] });
    });
  } finally { Object.assign(console, real); }
  for (const { t } of await d.query<{ t: string }>(`SELECT tablename::text AS t FROM pg_tables WHERE schemaname = 'public'`)) {
    for (const s of secret) assert.equal(await count(`"${t}" x WHERE x::text LIKE '%${s}%'`), 0, t);
  }
  for (const s of secret) assert.ok(!logged.join("\n").includes(s));
  assert.equal(await count(`"ImportBatch" WHERE status = 'DONE' AND file IS NOT NULL`), 0, "no file is kept after confirming");
});

test("the file is stored encrypted, and one left unfinished is deleted after 7 days", opts, async () => {
  const id = await asHome(() => startImport(ACTOR, file(["Z1,Zoya Khan,,2021-01-01,Acme India,Pune,Risk,Permanent,"]), "people.csv", "PEOPLE"));
  assert.equal(await count(`"ImportBatch" x WHERE id = '${id}' AND position('Zoya'::bytea in file) = 0 AND x::text NOT LIKE '%Zoya%'`), 1);
  const day = 86_400_000;
  await asHome(() => purgeImports(new Date(Date.now() + 6 * day)));
  assert.ok(await asHome(() => loadImport(id)));
  const done = await count(`"ImportBatch" WHERE status IN ('DONE', 'UNDONE')`);
  await asHome(() => purgeImports(new Date(Date.now() + 7 * day + 1000)));
  assert.equal(await asHome(() => loadImport(id)), null);
  assert.equal(await count(`"ImportBatch"`), done, "finished imports stay, to be undone or looked up");
});

test("past job changes come in as a second file (FR-B19)", opts, async () => {
  await moveIn(["H1,Hari Om,,2020-01-01,Acme India,Pune,Risk,Permanent,", "H2,Hema Jain,,2019-01-01,Acme India,Pune,Risk,Permanent,"]);
  const head = "Employee ID,Effective Date,Location,Department,Reporting Manager Employee Number,Remarks";
  const { id, p } = await upTo(["H1,2020-01-01,Bengaluru,Sales,H2,Joined", "H1,2022-04-01,,Risk,,Moved team", "H1,2018-01-01,Pune,,,Too early", "H9,2022-01-01,Pune,,,Nobody"], { head, kind: "HISTORY" });
  assert.deepEqual(p.lines.map((l) => l.state), ["new", "new", "problem", "problem"]);
  assert.deepEqual(p.missing, []);
  await save(id, p.digest);
  const then = await asOf("H1", "2021-06-01");
  assert.deepEqual([then.locationId, then.departmentId, then.boss, then.employmentType], ["blr", "sales", "H2", null]);
  assert.equal((await asOf("H1", "2023-01-01")).departmentId, "risk");
  await asHome(() => undoImport(v, ACTOR, id));
  assert.equal((await asOf("H1", "2021-06-01")).locationId, null);
});

test("the check sheet adds up: each difference is explained by listed rows (AC-B14)", opts, async () => {
  const { id } = await moveIn(["C1,Chitra Bose,,2021-01-01,Acme India,Pune,Risk,Permanent,", "C2,Charu Bose,,2021-01-01,Beta Services,Pune,Nowhere,Permanent,", "R1,Rita Sen,rita@example.test,2021-01-01,Acme India,Bengaluru,Sales,Permanent,"]);
  const r = (await asHome(() => loadImport(id)))!.state.result!;
  assert.deepEqual(r.totals.map((t) => t.name), ["Legal entity", "Department", "Location", "Status"]);
  for (const [i, dim] of r.totals.entries()) for (const [label, inFile, here] of dim.rows) {
    const explained = r.rows.reduce((n, x) => n + (x.here?.[i] === label ? 1 : 0) - (x.file?.[i] === label ? 1 : 0), 0);
    assert.equal(here - inFile, explained, `${dim.name} ${label}`);
  }
  assert.ok(r.rows.some((x) => x.number === "C2" && /Nowhere/.test(x.why)));
  await asHome(() => markChecked(ACTOR, id));
  assert.equal((await asHome(() => loadImport(id)))!.state.checked?.by, "admin");
});

test("a private value that can't be read is not repeated: the check sheet is kept, and private details are not for it", opts, async () => {
  const { p } = await upTo(["V1,Vina Shah,,2021-01-01,Acme India,Pune,Risk,Permanent,,31/02/1990,vina-at-home,Pune"], { head: `${HEAD},Date of Birth,Personal Email,Address`, order: "dmy" });
  assert.equal(p.lines[0].why.length, 2);
  assert.ok(!/1990|vina-at-home/.test(p.lines[0].why.join()), p.lines[0].why.join());
});

test("nobody imports a change to their own record (BR-5), and a preview that is out of date is not saved", opts, async () => {
  const row = (dept: string) => [`Y1,Asha Admin,asha@example.test,2021-01-01,Acme India,Pune,${dept},Permanent,`];
  await moveIn(row("Risk"));
  v = await me();
  assert.match((await upTo(row("Sales"))).p.lines[0].why.join(), /your own record/);
  const stale = await upTo(["Y2,Yash Pal,,2021-01-01,Acme India,Pune,Risk,Permanent,"]);
  await person("Someone Else");
  await refused(save(stale.id, stale.p.digest), /changed since this preview/);
  assert.equal(await count(`"Employee" WHERE number = 'Y2'`), 0);
});

test("a connection cut halfway saves nothing", opts, async () => {
  const was = await everything();
  const { id, p } = await upTo(["F1,Farah Ali,,2021-01-01,Acme India,Pune,Risk,Permanent,", "F2,Firoz Ali,,2021-01-01,Acme India,Pune,Risk,Permanent,F1"]);
  await d.query(`CREATE FUNCTION test_cut() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN PERFORM pg_terminate_backend(pg_backend_pid()); RETURN NEW; END $$`);
  await d.query(`CREATE TRIGGER test_cut BEFORE INSERT ON "AuditLog" FOR EACH ROW WHEN (NEW.action LIKE 'employee.import%') EXECUTE FUNCTION test_cut()`);
  await assert.rejects(save(id, p.digest));
  await d.query(`DROP FUNCTION test_cut() CASCADE`);
  assert.deepEqual(await everything(), was);
  assert.equal((await asHome(() => loadImport(id)))?.status, "PREVIEW");
  await save(id, (await asHome(() => previewImport(v, id))).digest);
  assert.equal(await count(`"Employee" WHERE number IN ('F1', 'F2')`), 2, "and it can be confirmed again");
});

test("a full export goes into an empty company and gives the same people, structure and history (AC-B15)", opts, async () => {
  await d.query(`UPDATE "OrgItem" SET "parentId" = 'sales' WHERE id = 'risk'`);
  await d.query(`UPDATE "OrgItem" SET code = 'G-4', "retiredOn" = '2026-01-01' WHERE id = 'g4'`);
  const r1 = await employee("R1");
  await asHome(() => savePrivate(ACTOR, r1.id, r1.version, { personalEmail: null, phone: "+91 98000 00000", birthDate: "1990-02-03", address: "=1+1", emergencyName: null, emergencyPhone: null }));
  await asHome(() => changeValues(ACTOR, r1.id, r1.version + 1, { values: { DEPARTMENT: null, GRADE: "g3" }, startsOn: "2027-03-01", reason: "Planned" }));
  // Left, and coming back next year.
  await moveIn(["Z1,Zara Ali,zara@example.test,2021-01-01,Acme India,Pune,Risk,Permanent,,2026-05-31"], { head: `${HEAD},Last Working Day` });
  const zara = await employee("Z1");
  await asHome(() => rehire(ACTOR, zara.id, zara.version, { joinedOn: "2027-02-01", values: { LEGAL_ENTITY: "acme", LOCATION: "blr", EMPLOYMENT_TYPE: "PERMANENT" } }));
  const { body, people } = await asHome(() => exportPeople(v, ACTOR));
  assert.equal(people, await count(`"Employee"`));
  assert.equal(await count(`"AuditLog" WHERE action = 'employee.export'`), 1);

  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email, "companyId") VALUES ('other-admin', 'Omar', 'SUPER_ADMIN', 'x', 'omar@example.test', 'other')`);
  const actor = { id: "other-admin", today: TODAY };
  await runAs("other", async () => {
    const ov = await viewerFor({ id: "other-admin", role: "SUPER_ADMIN", email: "omar@example.test" }, TODAY);
    const id = await startImport(actor, body, "employees.xlsx", "PEOPLE");
    assert.equal((await loadImport(id))?.status, "PREVIEW", "our own export needs no matching");
    const p = await previewImport(ov, id);
    assert.deepEqual(p.lines.filter((l) => l.state === "problem"), []);
    await confirmImport(ov, actor, id, { digest: p.digest, take: [] });
  });
  const of = (c: string) => Promise.all([
    d.query(`SELECT o.kind::text, o.name, o.code, p.name AS inside, o."retiredOn"::text FROM "OrgItem" o LEFT JOIN "OrgItem" p ON p.id = o."parentId" WHERE o."companyId" = '${c}' ORDER BY 1, 2`),
    d.query(`SELECT e.number, e.name, e."workEmail", e."knownFrom"::text, x.phone, x."birthDate"::text, x.address FROM "Employee" e LEFT JOIN "EmployeePrivate" x ON x."employeeId" = e.id WHERE e."companyId" = '${c}' ORDER BY 1`),
    d.query(`SELECT e.number, p."joinedOn"::text, p."noticeFrom"::text, p."lastDay"::text, p.reason FROM "EmploymentPeriod" p JOIN "Employee" e ON e.id = p."employeeId" WHERE e."companyId" = '${c}' ORDER BY 1, 2`),
    d.query(`SELECT e.number, c.field::text, c."startsOn"::text, c.reason, COALESCE(o.name, m.number, c."employmentType"::text) AS value FROM "EmploymentChange" c JOIN "Employee" e ON e.id = c."employeeId" LEFT JOIN "OrgItem" o ON o.id = c."itemId" LEFT JOIN "Employee" m ON m.id = c."managerId" WHERE c.current AND c."companyId" = '${c}' ORDER BY 1, 2, 3`),
  ]);
  const [ours, theirs] = [await of("home"), await of("other")];
  for (const i of [0, 1, 2, 3]) assert.deepEqual(theirs[i], ours[i]);
});

test("values standing where headings should be are not remembered; a pay column cannot be matched to anything (AC-B13)", opts, async () => {
  const row = "H1,Hari Das,,2021-01-01,Acme India,Pune,Risk,Permanent,,ABCDE1234F,\"1,250,000\",hari@example.test";
  const id = await asHome(() => startImport(ACTOR, file([row], row), "people.csv", "PEOPLE"));
  const columns: (Target | null)[] = ["number", "name", null, "joinedOn", "LEGAL_ENTITY", "LOCATION", "DEPARTMENT", "EMPLOYMENT_TYPE", null, null, null, null];
  await asHome(() => matchImport(ACTOR, id, { sheet: 0, row: 1, columns, order: null, same: {} }));
  const kept = JSON.stringify(await d.query(`SELECT state::text AS t FROM "ImportBatch" WHERE id = '${id}' UNION ALL SELECT rules::text FROM "ImportMapping"`));
  assert.doesNotMatch(kept, /abcde1234f|1,250,000|hari@/i);

  const pay = await asHome(() => startImport(ACTOR, file(["H2,Hema Rao,,2021-01-01,Acme India,Pune,Risk,Permanent,,900000"], `${HEAD},Annual CTC`), "people.csv", "PEOPLE"));
  await assert.rejects(asHome(() => matchImport(ACTOR, pay, { sheet: 0, row: 1, columns: ["number", "name", null, "joinedOn", "LEGAL_ENTITY", "LOCATION", "DEPARTMENT", "EMPLOYMENT_TYPE", null, "address"], order: null, same: {} })), /Annual CTC.*never kept/);
});

test("nobody undoes someone else's import of their own record (BR-5)", opts, async () => {
  const { id } = await moveIn(["O1,Omar Khan,omar@example.test,2021-01-01,Acme India,Pune,Risk,Permanent,"]);
  const omar = { ...v, selves: [(await employee("O1")).id] };
  await refused(asHome(() => undoImport(omar, { id: "omar", today: TODAY }, id)), /your own record/);
  await asHome(() => undoImport(omar, ACTOR, id)); // whoever brought their own record in may take it out again
  assert.equal(await count(`"Employee" WHERE number = 'O1'`), 0);
});

test("employee-profile: undo stops when someone it added has an About or has agreed to give papers", opts, async () => {
  for (const [number, table, cols] of [["ZK1", "EmployeeProfile", `profile, "updatedAt") VALUES ('{}', now(), `], ["ZK2", "EmployeeIdentity", `"consentText", "consentAt") VALUES ('x', now(), `]] as const) {
    const { id } = await moveIn([`${number},Zoya Khan,,2021-01-01,Acme India,Pune,Risk,Permanent,`]), zoya = await employee(number);
    const [names, values] = cols.split(") VALUES (");
    await d.query(`INSERT INTO "${table}"(${names}, "employeeId") VALUES (${values}'${zoya.id}')`);
    await refused(asHome(() => undoImport(v, ACTOR, id)), /can no longer be undone.*filled in/);
    await d.query(`DELETE FROM "${table}" WHERE "employeeId" = '${zoya.id}'`);
    await asHome(() => undoImport(v, ACTOR, id));
  }
});

test("undo stops when putting things back would break the rules", opts, async () => {
  const row = (n: string, name: string, boss = "", mail = "") => `${n},${name},${mail},2021-01-01,Acme India,Pune,Risk,Permanent,${boss}`;
  await moveIn([row("Q1", "Arun Sen"), row("Q2", "Meera Pal"), row("Q3", "Priya Das", "Q1", "priya.das@example.test")]);
  const { id } = await moveIn([row("Q3", "Priya Das", "Q2", "priya.new@example.test")]);
  const [arun, priya] = [await employee("Q1"), await employee("Q3")];
  // Her old address goes to someone new.
  const taken = await person("Pia Roy", {}, "2023-01-01", "priya.das@example.test");
  await refused(asHome(() => undoImport(v, ACTOR, id)), /can no longer be undone.*work email/);
  await d.query(`UPDATE "Employee" SET "workEmail" = NULL WHERE id = '${taken}'`);
  // Arun reports to Priya now, so she can't go back to reporting to him.
  await asHome(() => changeValues(ACTOR, arun.id, arun.version, { values: { MANAGER: priya.id }, startsOn: TODAY, reason: "Swap" }));
  await refused(asHome(() => undoImport(v, ACTOR, id)), /can no longer be undone/);
  assert.equal((await asOf("Q3")).boss, "Q2", "and nothing has moved");
});

test("an import isn't undone while a joining task belongs to someone it added", opts, async () => {
  const { id } = await moveIn(["J1,Jaya Rao,,2021-01-01,Acme India,Pune,Risk,Permanent,"]);
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email) VALUES ('joiner', 'Joiner', 'CANDIDATE', 'x', 'joiner@example.test')`);
  await d.query(`INSERT INTO "Offer"(id, "candidateId") VALUES ('joiner-offer', 'joiner')`);
  await d.query(`INSERT INTO "Joining"(id, "offerId", "joinOn", documents) VALUES ('joiner-joining', 'joiner-offer', '2027-01-01', '[]')`);
  await d.query(`INSERT INTO "JoiningTask"(id, "joiningId", name, owner, "ownerId", days) VALUES ('joiner-task', 'joiner-joining', 'Laptop', 'PERSON', '${(await employee("J1")).id}', 0)`);
  await refused(asHome(() => undoImport(v, ACTOR, id)), /a joining task belongs to someone it added/);
  await d.query(`DELETE FROM "JoiningTask"`);
  await asHome(() => undoImport(v, ACTOR, id));
  assert.equal(await count(`"Employee" WHERE number = 'J1'`), 0);
});

test("an import isn't undone once someone it added accepted a policy or asked for a letter", opts, async () => {
  const { id } = await moveIn(["P1,Pia Rao,,2021-01-01,Acme India,Pune,Risk,Permanent,"]);
  const who = (await employee("P1")).id;
  await d.query(`INSERT INTO "LetterTemplate"(id, name, body, purpose, "updatedById", "updatedAt") VALUES ('import-letter', 'Import letter', 'x', 'GENERAL', 'admin', now())`);
  await d.query(`INSERT INTO "LetterRequest"(id, "employeeId", "templateId") VALUES ('import-ask', '${who}', 'import-letter')`);
  await refused(asHome(() => undoImport(v, ACTOR, id)), /accepted a policy or asked for a letter/);
  await d.query(`DELETE FROM "LetterRequest"`);
  await d.query(`INSERT INTO "CompanyPolicy"(id, name) VALUES ('import-policy', 'Import policy')`);
  await d.query(`INSERT INTO "PolicyVersion"(id, "policyId", number, body, sha256, "startsOn", "publishedAt", "publishedById", "createdById", "updatedAt") VALUES ('import-version', 'import-policy', 1, 'x', 'x', '2026-01-01', now(), 'admin', 'admin', now())`);
  await d.query(`INSERT INTO "PolicyAcceptance"(id, "versionId", "employeeId", "periodId", sha256, "acceptedOn", way) SELECT 'import-accept', 'import-version', "employeeId", id, 'x', '2026-02-01', 'SIGNED_IN' FROM "EmploymentPeriod" WHERE "employeeId" = '${who}'`);
  await refused(asHome(() => undoImport(v, ACTOR, id)), /accepted a policy or asked for a letter/);
});

test("undoing an import leaves the places a job uses by now", opts, async () => {
  const { id } = await moveIn(["J2,Jaya Rao,,2021-01-01,Acme India,Surat,Risk,Permanent,"], { words: { LOCATION: { surat: "new" } } });
  await d.query(`INSERT INTO "JobRole"(id, name) VALUES ('import-role', 'Import role')`);
  await d.query(`INSERT INTO "Drive"(id, title, "roleId", "createdById") VALUES ('import-drive', 'A job', 'import-role', 'admin')`);
  await d.query(`INSERT INTO "Opening"(id, "driveId", description, "locationId", places, "createdById") SELECT 'import-job', 'import-drive', 'x', id, 1, 'admin' FROM "OrgItem" WHERE name = 'Surat'`);
  await asHome(() => undoImport(v, ACTOR, id));
  assert.deepEqual([await count(`"Employee" WHERE number = 'J2'`), await count(`"OrgItem" WHERE name = 'Surat'`)], [0, 1]);
});

test("two imports can be undone one after the other", opts, async () => {
  const row = (place: string) => `V1,Vani Rao,,2021-01-01,Acme India,${place},Risk,Permanent,`;
  const was = await everything();
  const [a, b, c] = [await moveIn([row("Pune")]), await moveIn([row("Bengaluru")]), await moveIn([row("Pune")])];
  for (const x of [c, b, a]) await asHome(() => undoImport(v, ACTOR, x.id));
  assert.deepEqual(await everything(), was);
});

test("a word HR chose to skip is skipped, though we know it; and it is not remembered", opts, async () => {
  const head = `${HEAD},Status`;
  const row = "W1,Wasim Ali,,2021-01-01,Acme India,Pune,Risk,Permanent,,Confirmed";
  const skipped = await upTo([row], { head, words: { status: { confirmed: "" }, LOCATION: { pune: "" } } });
  assert.equal(skipped.p.lines[0].state, "problem");
  assert.match(skipped.p.lines[0].why.join(" "), /Confirmed.*Pune|Pune.*Confirmed/);
  assert.equal((await upTo([row], { head })).p.lines[0].state, "new");
  // Left open because it was not here yet: found once it is.
  await upTo([row.replace("Risk", "Treasury")], { head, words: { DEPARTMENT: { treasury: "" } } });
  await d.query(`INSERT INTO "OrgItem"(id, kind, name) VALUES ('treasury', 'DEPARTMENT', 'Treasury')`);
  assert.equal((await upTo([row.replace("Risk", "Treasury")], { head })).p.lines[0].state, "new");
});
