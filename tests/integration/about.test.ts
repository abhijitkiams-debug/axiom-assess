// employee-profile tasks 7, 8, 9 and 14 (FR-4, FR-5, FR-13, BR-1, BR-5, AC-2, AC-8): About, the further private details, and the day everything goes.
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { aboutOf, fillAbout, fillFromCandidate, saveAbout } from "../../src/lib/people/about";
import { openPrivate, savePrivate } from "../../src/lib/people/changes";
import { contact, moreFrom } from "../../src/lib/people/form";
import { forForm } from "../../src/lib/people/look";
import { openDetails, saveMoreDetails, savePaperWords, switchPapers } from "../../src/lib/people/paper-list";
import { addStaffPaper, agree } from "../../src/lib/people/papers";
import { purgeStaffPapers } from "../../src/lib/people/profile-cleanup";
import type { SessionUser } from "../../src/lib/session";
import { fieldBasics, mandate, someone } from "../helpers/field";
import { AADHAAR, as, HR, jpg } from "../helpers/papers";
import { ACTOR, asHome, peopleDb, person, refused, setEmployeeAccess } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
const ADMIN = { id: "admin", today: "2026-12-25" };
let d: Awaited<ReturnType<typeof peopleDb>>, n = 0;
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb(); await fieldBasics(d.query);
  await asHome(() => setEmployeeAccess(ADMIN, "hema", { everyone: true, entityIds: [], locationIds: [] }));
});
after(async () => { await d?.close(); });

async function hired(name: string, values = {}): Promise<{ id: string; me: SessionUser }> {
  const user = `w${++n}`, id = await person(name, values);
  await prisma.user.create({ data: { id: user, name, role: "EMPLOYEE", passwordHash: "x" } });
  await prisma.employee.update({ where: { id }, data: { userId: user } });
  return { id, me: as(user, "EMPLOYEE") };
}
const JOB = { title: "Analyst", company: "Old Co", from: "2020-01" };
const form = (x: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(x)) f.set(k, v); return f; };

t("AC-2: they and HR change their About; a manager and a colleague don't find it; nothing in it is required", async () => {
  const boss = await hired("Boss"), { id, me } = await hired("Asha", { MANAGER: boss.id }), other = await hired("Colleague");
  assert.deepEqual([(await aboutOf(me, id))!.version, (await aboutOf(me, id))!.about], [0, {}]);
  assert.equal(await saveAbout(me, id, 0, { headline: " Accountant ", jobs: [JOB], links: ["github.com/asha", "www.linkedin.com/in/asha"], expectedPay: "500000", cities: ["Pune"] }), null);
  const a = (await aboutOf(HR, id))!;
  assert.deepEqual(a.about, { headline: "Accountant", jobs: [JOB], links: ["https://www.linkedin.com/in/asha", "https://github.com/asha"] }, "LinkedIn first, and nothing that isn't asked here");
  for (const u of [boss.me, other.me, as("neha", "INTERVIEWER"), as("ravi", "RECRUITER")]) {
    assert.equal(await aboutOf(u, id), null);
    await refused(saveAbout(u, id, 1, {}), /not found/i);
  }
  assert.equal(await saveAbout(HR, id, 1, { ...a.about, skills: ["GST"] }), null);
  await refused(saveAbout(me, id, 1, { headline: "Mine" }), /someone else changed/i);
  assert.deepEqual((await aboutOf(me, id))!.about.skills, ["GST"], "the second of two is told, and nothing is lost");
  assert.equal(await saveAbout(me, id, 2, {}), null);
  assert.deepEqual((await aboutOf(me, id))!.about, {});
});

t("what is wrong is said at its own field, and no text keeps a whole Aadhaar number", async () => {
  const { id, me } = await hired("Bina");
  assert.deepEqual(Object.keys((await saveAbout(me, id, 0, { jobs: [{ title: "x" }], links: ["nothing"] }))!).sort(), ["jobs.0.company", "links.0"]);
  assert.match((await saveAbout(me, id, 0, { links: Array(6).fill("a.example") }))!.links, /5/);
  await refused(saveAbout(me, id, 0, { jobs: [{ ...JOB, about: `My number is ${AADHAAR}` }] }), /whole Aadhaar/);
  await refused(saveAbout(me, id, 0, { links: [`https://x.example/${AADHAAR}`] }), /whole Aadhaar/);
  assert.equal((await aboutOf(me, id))!.version, 0);
});

t("what was saved goes through the form and back: years and numbers too, and entries copied without a degree or a first month", async () => {
  const { id, me } = await hired("Binoy");
  const about = { education: [{ level: "Graduate", institute: "IIT", from: 2020, to: 2024 }], itSkills: [{ name: "Excel", years: 3 }] };
  assert.equal(await saveAbout(me, id, 0, forForm(about)), null);
  const kept = (await aboutOf(me, id))!.about;
  assert.deepEqual(kept, about);
  assert.equal(await saveAbout(me, id, 1, { ...forForm(kept), headline: "New" }), null);
  assert.deepEqual((await aboutOf(me, id))!.about, { ...about, headline: "New" });
  const said = await prisma.auditLog.findFirstOrThrow({ where: { action: "employee.about.edit", entityId: id }, orderBy: { createdAt: "desc" } });
  assert.deepEqual(said.meta, { fields: ["headline"] }, "the log names what changed, and nothing else");
  assert.equal(await saveAbout(me, id, 2, { education: [{ subject: "CS", institute: "IIT" }], jobs: [{ title: "Intern", company: "Lab" }] }), null);
});

t("many may save at the same moment: none waits for a second way into the database", async () => {
  const all = await Promise.all(Array.from({ length: 24 }, (_, i) => hired(`Crowd ${i}`)));
  assert.deepEqual(new Set(await Promise.all(all.map(({ id, me }) => saveAbout(me, id, 0, { headline: "x" })))), new Set([null]));
});

t("FR-5: what they sent when they applied comes along, without what was only for that job; a student's own profile does too", async () => {
  const k = await mandate(), who = await someone(k, { moved: "2026-12-22T06:00:00Z", link: "https://linkedin.com/in/c", profile: { headline: "Collector", jobs: [JOB], cities: ["Pune"], wanted: { role: "x" }, notice: "MORE", summary: `I am ${AADHAAR}` } });
  const { id, me } = await hired("Chitra");
  assert.equal(await prisma.$transaction((tx) => fillAbout(tx, ACTOR, id, who, k)), true);
  assert.deepEqual((await aboutOf(me, id))!.about, { headline: "Collector", jobs: [JOB], links: ["https://linkedin.com/in/c"] }, "nor a text with a whole number in it");
  assert.equal(await prisma.$transaction((tx) => fillAbout(tx, ACTOR, id, who, k)), false, "only an empty one is filled");
  await saveAbout(me, id, 1, { headline: "Mine" });
  await prisma.candidateProfile.create({ data: { userId: who, links: ["https://linkedin.com/in/own"] } });
  await prisma.application.updateMany({ where: { userId: who }, data: { link: null } });
  const again = await hired("Charu");
  await prisma.$transaction((tx) => fillAbout(tx, ACTOR, again.id, who, k));
  assert.deepEqual((await aboutOf(again.me, again.id))!.about.links, ["https://linkedin.com/in/own"], "the form of today asks for no link, so their own profile's comes along");
  assert.equal(((await prisma.application.findFirstOrThrow({ where: { userId: who } })).profile as { headline: string }).headline, "Collector", "the application stays as it was sent");

  const s = await hired("Divya");
  await prisma.user.create({ data: { id: "stu", name: "Divya", role: "CANDIDATE", passwordHash: "x" } });
  await prisma.candidateProfile.create({ data: { userId: "stu", summary: "Hello", links: ["https://github.com/d"], skills: ["SQL"], education: [{ institution: "IIT", degree: "B.Tech", field: "CS", score: "8.1", startYear: 2020, endYear: 2024 }], experience: [{ organisation: "Lab", title: "Intern", start: "Jun 2023", end: "Present", description: "Did" }] } });
  await prisma.employee.update({ where: { id: s.id }, data: { candidateId: "stu" } });
  assert.deepEqual([(await aboutOf(HR, s.id))!.fillable, (await aboutOf(s.me, s.id))!.fillable], [true, false], "HR is asked before it is filled");
  await refused(fillFromCandidate(s.me, s.id), /not found/i);
  await fillFromCandidate(HR, s.id);
  const a = (await aboutOf(s.me, s.id))!;
  assert.deepEqual(a.about.education, [{ subject: "B.Tech, CS", institute: "IIT", marks: "8.1", from: 2020, to: 2024 }]);
  assert.deepEqual(a.about.jobs, [{ title: "Intern", company: "Lab", from: "2023-06", about: "Did" }]);
  assert.equal((await aboutOf(HR, s.id))!.fillable, false);
  await refused(fillFromCandidate(HR, s.id), /already/i);
});

t("FR-13: further private details are off; what is switched on is sealed, logged without its words, and hidden again when switched off", async () => {
  const { id } = await hired("Esha"), { version } = await prisma.employee.findUniqueOrThrow({ where: { id } });
  assert.deepEqual(await openDetails(ACTOR, id), { details: null, asks: [] });
  await refused(saveMoreDetails(ADMIN, ["bloodGroup"]), /months/); // not before there is a day it goes
  await savePaperWords(ADMIN, { text: "I agree.", months: 6 });
  await saveMoreDetails(ADMIN, ["bloodGroup", "nominee", "nothing"]);
  const f = form({ "more.bloodGroup": "O+", "more.nominee": "Ravi, brother", "more.gender": "Woman" });
  await savePrivate(ACTOR, id, version, { phone: "1", more: moreFrom(f, ["bloodGroup", "nominee"]) });
  const { details, asks } = await openDetails(ACTOR, id);
  assert.deepEqual([details!.more, asks], [{ bloodGroup: "O+", nominee: "Ravi, brother" }, ["bloodGroup", "nominee"]]);
  const row = await prisma.employeePrivate.findUniqueOrThrow({ where: { employeeId: id } });
  assert.ok(row.more && !row.more.includes("Ravi"));
  const said = JSON.stringify(await prisma.auditLog.findMany({ where: { entityId: id } }));
  assert.ok(said.includes("nominee") && !said.includes("Ravi"));
  await saveMoreDetails(ADMIN, ["bloodGroup"]);
  assert.deepEqual((await openDetails(ACTOR, id)).details!.more, { bloodGroup: "O+" });
  await savePrivate(ACTOR, id, version + 1, { more: { bloodGroup: "" } });
  assert.deepEqual((await openPrivate(ACTOR, id))!.more, { nominee: "Ravi, brother" }, "what is off stays as it was");
  await refused((async () => { moreFrom(form({ "more.bloodGroup": "Z" }), ["bloodGroup"]); })(), /from the list/);
  await refused((async () => { moreFrom(form({ "more.nominee": AADHAAR }), ["nominee"]); })(), /whole Aadhaar/);
  await refused((async () => { contact(form({ address: `Flat 2, ${AADHAAR}` })); })(), /whole Aadhaar/);
  for (const k of ["phone", "emergencyPhone"]) {
    await refused((async () => { contact(form({ [k]: AADHAAR })); })(), /whole Aadhaar/);
    for (const real of ["+91 98765 43210", "91 98765 43210", "98765 43210"]) contact(form({ [k]: real }));
  }
  for (let i = 0; i < 100; i++) contact(form({ phone: `9198765432${String(i).padStart(2, "0")}` })); // one in ten of these passes for an Aadhaar number
  await refused((async () => { contact(form({ personalEmail: `${AADHAAR.replaceAll(" ", "")}@example.test` })); })(), /whole Aadhaar/);
  await saveMoreDetails(ADMIN, []);
});

t("AC-8: papers, About and the further details go the set months after the last day; not for who came back, and not before the months are set", async () => {
  const gone = await hired("Gita"), back = await hired("Hansa"), here = await hired("Indu");
  await savePaperWords(ADMIN, { text: "I agree.", months: 6 }); await switchPapers(ADMIN, true); await saveMoreDetails(ADMIN, ["nationality"]);
  for (const { id, me } of [gone, back, here]) {
    await agree(me, id, "I agree."); await addStaffPaper(me, id, { askId: "aadhaar-back", file: jpg() }); await saveAbout(me, id, 0, { headline: "x" });
    await savePrivate(ACTOR, id, (await prisma.employee.findUniqueOrThrow({ where: { id } })).version, { phone: "1", more: { nationality: "Indian" } });
  }
  await prisma.employmentPeriod.updateMany({ where: { employeeId: { in: [gone.id, back.id] } }, data: { lastDay: new Date("2026-08-31"), reason: "x" } });
  await prisma.employmentPeriod.create({ data: { employeeId: back.id, joinedOn: new Date("2026-10-01") } });
  const left = async () => [await prisma.employeeIdentity.count(), await prisma.employeePaper.count(), await prisma.employeeProfile.count({ where: { employeeId: { in: [gone.id, back.id, here.id] } } }), await prisma.employeePrivate.count({ where: { more: { not: null }, employeeId: { in: [gone.id, back.id, here.id] } } })];
  await purgeStaffPapers("2027-02-27");
  assert.deepEqual(await left(), [3, 3, 3, 3]);
  await prisma.setting.updateMany({ where: { key: "people.papers" }, data: { value: { on: false, months: null } } });
  await purgeStaffPapers("2030-01-01");
  assert.deepEqual(await left(), [3, 3, 3, 3]);
  await savePaperWords(ADMIN, { text: "I agree.", months: 6 });
  await purgeStaffPapers("2027-02-28"); await purgeStaffPapers("2027-02-28"); // 31 August and six months
  assert.deepEqual(await left(), [2, 2, 2, 2]);
  assert.equal(await prisma.auditLog.count({ where: { action: "employee.papers.purge", entityId: gone.id } }), 1);
  assert.equal((await prisma.employeePrivate.findUniqueOrThrow({ where: { employeeId: gone.id } })).phone, "1", "the rest of the record stays, as today");
});
