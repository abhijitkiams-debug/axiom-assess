// easy-to-use FR-4 to FR-6, BR-4, AC-3: one search over records, each kind by the rule of its own list, so nobody finds whom they can't open.
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma, runAs } from "../../src/lib/db";
import type { Staff } from "../../src/lib/modules";
import { search } from "../../src/lib/search";
import type { Role, SessionUser } from "../../src/lib/session";
import { fieldBasics, mandate, someone } from "../helpers/field";
import { asHome, peopleDb, person, setEmployeeAccess } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

process.env.SETTINGS_KEY ??= "test-only-settings-key-0123456789abcdef";
const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>, m = "", blr = "", pune = "", gone = "";
const who = (id: string, role: Role, more: Partial<SessionUser> = {}) => ({ id, role, name: id, email: null, collegeId: null, companyId: "home", ...more }) as SessionUser;
const made = (levels: Staff["levels"], more: Partial<Staff> = {}) => who("omar", "STAFF", { staff: { role: "Made", levels, ticks: [], organisations: [], openings: [], allMandates: false, ...more } });
/** What is found, as "Kind: name, name". */
const finds = async (u: SessionUser, q: string) => (await asHome(() => search(u, q))).map((k) => `${k.title}: ${k.failed ? "failed" : k.items.map((i) => i.label).join(", ")}`);

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await fieldBasics(d.query);
  await d.query(`INSERT INTO "College"(id, name, code) VALUES ('north', 'North', 'NOR'), ('south', 'South', 'SOU')`);
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email, "collegeId", "rollNumber") VALUES ('omar', 'Omar', 'STAFF', 'x', 'omar@example.test', NULL, NULL), ('emp', 'Zed Bengaluru', 'EMPLOYEE', 'x', NULL, NULL, NULL), ('cara', 'Cara', 'COLLEGE_ADMIN', 'x', 'cara@example.test', 'north', NULL),
    ('s1', 'Zed North', 'CANDIDATE', 'x', 'zn@example.test', 'north', 'R1'), ('s2', 'Zed South', 'CANDIDATE', 'x', 'zs@example.test', 'south', 'R2'), ('int', 'Ina', 'INTERVIEWER', 'x', NULL, NULL, NULL), ('v', 'Vic', 'VIEWER', 'x', NULL, NULL, NULL)`);
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email, "companyId") VALUES ('o1', 'Zed Other', 'CANDIDATE', 'x', 'zo@example.test', 'other')`);
  blr = await person("Zed Bengaluru", {}, "2023-01-01", "zed.b@example.test"); pune = await person("Zed Pune", { LOCATION: "pune" }); gone = await person("Zed Gone");
  await asHome(async () => {
    await setEmployeeAccess({ id: "admin" }, "hema", { everyone: true, entityIds: [], locationIds: [] });
    await prisma.employee.update({ where: { id: blr }, data: { userId: "emp" } });
    await prisma.employmentPeriod.updateMany({ where: { employeeId: gone }, data: { lastDay: new Date("2024-01-31") } });
    m = await mandate(); await someone(m, { name: "Zed Field", phone: "9811122233" }); await mandate({ assigneeId: "sara", lenderId: "bfin", cityId: "surat" });
    await prisma.drive.create({ data: { id: "job", title: "Zed wrangler", roleId: "officer", status: "RUNNING", createdById: "hema", opening: { create: { id: "jobo", createdById: "hema", description: "x" } } } });
    await prisma.drive.create({ data: { id: "campus", title: "Zed campus drive", roleId: "officer", status: "RUNNING", createdById: "hema", colleges: { create: { collegeId: "south" } } } });
  });
});
after(async () => { await d?.close(); });
const t = (name: string, fn: () => Promise<void>) => test(name, opts, fn);
const HEMA = who("hema", "HR"), RAVI = who("ravi", "RECRUITER"), SARA = who("sara", "RECRUITER"), EMP = who("emp", "EMPLOYEE");

t("HR finds every kind in one go; those who left are marked; each leads to its own page", async () => {
  assert.deepEqual(await finds(HEMA, "zed"), ["Employees: Zed Bengaluru, Zed Gone, Zed Pune", "Candidates: Zed North, Zed South", "People in mandates: Zed Field", "Jobs: Zed wrangler", "Drives: Zed campus drive"]);
  const [people, cands, field, jobs, drives] = await asHome(() => search(HEMA, "zed"));
  assert.deepEqual(people.items.map((i) => [i.href, /left/i.test(i.note)]), [[`/console/employees/${blr}`, false], [`/console/employees/${gone}`, true], [`/console/employees/${pune}`, false]]);
  assert.match(people.all!, /^\/console\/employees\?.*q=zed/);
  assert.equal(cands.items[0].href, "/console/candidates/s1");
  assert.match(field.items[0].href, new RegExp(`^/console/mandates/${m}/`));
  assert.deepEqual([jobs.items[0].href, drives.items[0].href], ["/console/openings/jobo", "/console/drives/campus"]);
});

t("by number, work email, phone and mandate number, as their lists do", async () => {
  const number = (await asHome(() => prisma.employee.findUniqueOrThrow({ where: { id: pune } }))).number;
  assert.deepEqual(await finds(HEMA, number), ["Employees: Zed Pune"]);
  assert.deepEqual(await finds(HEMA, "zed.b@"), ["Employees: Zed Bengaluru"]);
  assert.deepEqual(await finds(HEMA, "98111 22233"), ["People in mandates: Zed Field"]);
  const { number: no } = await asHome(() => prisma.mandate.findUniqueOrThrow({ where: { id: m } }));
  assert.deepEqual(await finds(HEMA, `M-0${no}`), [`Mandates: M-0${no} Mumbai, A Bank`]);
  assert.deepEqual(await finds(HEMA, "%"), [], "too short"); assert.deepEqual(await finds(HEMA, "%%"), [], "as typed, not a pattern");
});

t("a recruiter finds only in the mandates given to them", async () => {
  assert.deepEqual(await finds(RAVI, "zed"), ["People in mandates: Zed Field"]);
  assert.deepEqual(await finds(SARA, "zed"), []);
  assert.deepEqual((await finds(SARA, "surat")).length, 1);
  assert.deepEqual(await finds(RAVI, "surat"), []);
});

t("HR for one place: their own people, and a colleague elsewhere only as the directory shows them, once", async () => {
  await asHome(() => setEmployeeAccess({ id: "admin" }, "hema", { everyone: false, entityIds: [], locationIds: ["pune"] }));
  assert.equal((await finds(HEMA, "zed"))[0], "Employees: Zed Pune", "not employed themselves, so no directory");
  await asHome(async () => { await prisma.employee.update({ where: { id: blr }, data: { userId: "hema" } }); });
  const [people, colleagues] = await asHome(() => search(HEMA, "zed"));
  assert.deepEqual([people.title, people.items.map((i) => i.label).sort()], ["Employees", ["Zed Bengaluru", "Zed Pune"]], "their own record is in their list too");
  assert.notEqual(colleagues.title, "Colleagues", "nobody twice, and not who left");
  await asHome(async () => { await prisma.employee.update({ where: { id: blr }, data: { userId: "emp" } }); await setEmployeeAccess({ id: "admin" }, "hema", { everyone: true, entityIds: [], locationIds: [] }); });
});

t("an employee finds colleagues as the directory does, and nothing of hiring", async () => {
  assert.deepEqual(await finds(EMP, "zed"), ["Colleagues: Zed Bengaluru, Zed Pune"]);
  const [c] = await asHome(() => search(EMP, "zed"));
  assert.deepEqual([c.items[1].href, c.all], [`/my/chart/people/${pune}`, "/my/directory?q=zed"]);
  assert.doesNotMatch(JSON.stringify(c), /E-\d|left/, "no number, and nobody who left");
});

t("an Organisation Admin finds their own students; a viewer, an interviewer and a stranger find nobody", async () => {
  assert.deepEqual(await finds(who("cara", "COLLEGE_ADMIN", { collegeId: "north" }), "zed"), ["Candidates: Zed North"]);
  for (const u of [who("v", "VIEWER"), who("int", "INTERVIEWER"), who("s1", "CANDIDATE")]) assert.deepEqual(await finds(u, "zed"), [], u.role);
});

t("a company-made role finds what its modules open, and there only what was given to it", async () => {
  await asHome(() => setEmployeeAccess({ id: "admin" }, "omar", { everyone: false, entityIds: [], locationIds: ["pune"] }));
  assert.deepEqual(await finds(made({}), "zed"), []);
  assert.deepEqual(await finds(made({ EMPLOYEES: "SEE" }), "zed"), ["Employees: Zed Pune"]);
  assert.deepEqual(await finds(made({ CANDIDATES: "SEE" }, { organisations: ["south"] }), "zed"), ["Candidates: Zed South"]);
  assert.deepEqual(await finds(made({ OPENINGS: "SEE" }, { openings: ["jobo"] }), "zed"), ["Jobs: Zed wrangler"]);
  assert.deepEqual(await finds(made({ OPENINGS: "SEE" }), "zed"), []);
  assert.deepEqual(await finds(made({ CAMPUS: "SEE" }, { organisations: ["north"] }), "zed"), []);
  assert.deepEqual(await finds(made({ CAMPUS: "SEE" }, { organisations: ["south"] }), "zed"), ["Drives: Zed campus drive"]);
  assert.deepEqual(await finds(made({ FIELD: "SEE" }, { allMandates: true }), "zed"), ["People in mandates: Zed Field"]);
});

t("another company's people are never found, from either side", async () => {
  assert.ok(!(await finds(HEMA, "zed")).join().includes("Other"));
  const theirs = await runAs("other", () => search(who("x", "SUPER_ADMIN", { companyId: "other" }), "zed"));
  assert.deepEqual(theirs.flatMap((k) => k.items.map((i) => i.label)), ["Zed Other"]);
});

t("nothing private is read: no phone, salary, paper, question or harassment case comes along (BR-4)", async () => {
  await d.query(`INSERT INTO "Prospect"(id, name, email, phone, source, "consentText", "consentAt", "addedById", "companyId", "deleteOn") VALUES ('p1', 'Zed Waiting', 'zw@example.test', '9800000123', 'A friend', 'x', now(), 'hema', 'home', current_date + 300)`);
  const all = JSON.stringify(await asHome(() => search(HEMA, "zed")));
  assert.doesNotMatch(all, /9811122233|9800000123|salary|consent/i);
});

t("a kind that can't be read says so, and the others still answer", async () => {
  const log = console.error, said: string[] = [], u = made({ CAMPUS: "SEE", EMPLOYEES: "SEE" });
  Object.defineProperty(u.staff, "organisations", { get: () => { throw new Error("zed in the error"); } });
  console.error = (...a) => { said.push(a.join(" ")); };
  try { assert.deepEqual(await finds(u, "zed"), ["Employees: Zed Pune", "Drives: failed"]); } finally { console.error = log; }
  assert.ok(said.length === 1 && !said[0].includes("zed"), "the log doesn't repeat what was typed");
});
