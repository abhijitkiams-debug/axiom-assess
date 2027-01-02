// experienced-candidates task 10: a file of experienced people, checked before anything is saved (FR-7, BR-2, BR-4, AC-4).
import "../helpers/server-only.cjs";
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { looksExperienced, cancelCandidates, candidateImport, confirmCandidates, previewCandidates, startCandidates, TEMPLATE } from "../../src/lib/candidates/import";
import { addProspect } from "../../src/lib/candidates/prospects";
import { saveCompany } from "../../src/lib/company";
import { prisma, runAs } from "../../src/lib/db";
import type { Staff } from "../../src/lib/modules";
import { saveOpening, setOpeningState } from "../../src/lib/openings/openings";
import { addDays, todayIn } from "../../src/lib/people/fields";
import { purgeImports } from "../../src/lib/people/import";
import type { SessionUser } from "../../src/lib/session";
import { writeSheet } from "../../src/lib/sheets";
import { ACTOR, asHome, peopleDb, refused } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

process.env.SETTINGS_KEY ??= "test-only-settings-key-0123456789abcdef";
const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>, job = "";
const actor = { ...ACTOR, today: todayIn("Asia/Kolkata") };
const hr = { id: "admin", role: "SUPER_ADMIN", collegeId: null } as SessionUser;
const made = (x: Partial<Staff>) => ({ id: "admin", role: "STAFF", collegeId: null, staff: { role: "R", levels: { OPENINGS: "MANAGE", CANDIDATES: "SEE" }, ticks: [], organisations: [], openings: [], allMandates: false, ...x } }) as unknown as SessionUser;
const start = (csv: string | Buffer, x: { openingId?: string | null; source?: string; agreed?: boolean; name?: string } = {}) =>
  asHome(() => startCandidates(actor, Buffer.from(csv), x.name ?? "people.csv", { openingId: null, source: "An agency", agreed: true, ...x }));
const look = (id: string, u = hr) => asHome(() => previewCandidates(u, id));
const save = async (id: string, also: number[] = []) => { const { digest } = await look(id); return asHome(() => confirmCandidates(hr, actor, id, digest, also)); };
const count = async (t: "Prospect" | "Application" | "ImportBatch") => (await d.query<{ n: number }>(`SELECT count(*)::int AS n FROM "${t}"`))[0].n;
const HEAD = "Name,Email,Phone,Years of experience,Current company,Current title,Current city,Notice period (days),How they came,Link,Note";

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  await d.query(`INSERT INTO "JobRole"(id, name) VALUES ('acc', 'Bookkeeping')`);
  await asHome(async () => {
    await saveCompany(ACTOR, { name: "Acme India", slug: "acme" });
    job = await saveOpening(actor, null, { title: "Accountant", roleId: "acc", description: "Look after the books.", entityId: "acme", locationId: "pune", departmentId: "sales", employmentType: "PERMANENT", places: 5, lastDay: null });
    await setOpeningState(actor, job, "OPEN");
  });
});
beforeEach(async () => { if (hasTestDb) for (const t of ["ImportBatch", "Application", "Prospect"]) await d.query(`DELETE FROM "${t}"`); });
after(async () => { await d?.close(); });

test("500 rows are checked, then saved; the same file again adds nobody (AC-4)", opts, async () => {
  const csv = [HEAD, ...Array.from({ length: 500 }, (_, i) => `Person ${i},p${i}@example.test,98765${String(i).padStart(5, "0")},${i % 20},Acme,Clerk,Pune,30,,,`)].join("\n");
  const id = await start(csv);
  const { fresh, here, bad } = await look(id);
  assert.deepEqual([fresh.length, here.length, bad.length, await count("Prospect")], [500, 0, 0, 0], "nothing is saved by looking");
  await save(id);
  assert.equal(await count("Prospect"), 500);
  const p = await asHome(() => prisma.prospect.findFirstOrThrow({ where: { email: "p7@example.test" } }));
  assert.deepEqual([p.name, p.phone, Number(p.years), p.company, p.title, p.city, p.noticeDays, p.source, p.addedById], ["Person 7", "9876500007", 7, "Acme", "Clerk", "Pune", 30, "An agency", "admin"]);
  assert.match(p.consentText, /12 months from that day if they have no job yet/);
  const again = await start(csv), second = await look(again);
  assert.deepEqual([second.fresh.length, second.here.length], [0, 500]);
  await refused(save(again), /nobody new/);
  assert.equal(await count("Prospect"), 500);
  await assert.rejects(start(`${csv}\nOne More,more@example.test,,,,,,,,,`), /maximum 500/);
});

test("into a job they are applications, each with its entry in the log", opts, async () => {
  const id = await start(`${HEAD}\nRavi Menon,ravi@example.test,,"6 years",Acme,Accountant,Pune,1 month,Walked in,linkedin.com/in/ravi,Knows Tally`, { openingId: job });
  await save(id);
  const a = await asHome(() => prisma.application.findFirstOrThrow());
  assert.deepEqual([a.openingId, a.name, Number(a.years), a.noticeDays, a.source, a.link, a.note, a.userId], [job, "Ravi Menon", 6, 30, "Walked in", "https://linkedin.com/in/ravi", "Knows Tally", null]);
  assert.match(a.consentText, /confirmed that the person agreed/);
  assert.equal(await count("Prospect"), 0);
  assert.equal((await d.query<{ n: number }>(`SELECT count(*)::int AS n FROM "AuditLog" WHERE action = 'application.create' AND "entityId" = '${a.id}'`))[0].n, 1);
});

test("the check says who is new, who may be here already and what is refused and why", opts, async () => {
  await asHome(() => addProspect(actor, (() => { const f = new FormData(); for (const [k, v] of Object.entries({ name: "Old Friend", email: "old@example.test", source: "x", agreed: "yes" })) f.set(k, v); return f; })()));
  const id = await start([HEAD, "New One,new@example.test,,,,,,,,,", "Old Again,OLD@example.test,,,,,,,,,", ",nameless@example.test,,,,,,,,,", "No Contact,,,,,,,,,,", "Bad Mail,not-an-email,,,,,,,,,", "Bad Years,y@example.test,,lots,,,,,,,",
    "New Twin,NEW@example.test,,,,,,,,,", "Shared One,,9876500001,,,,,,,,", "Shared Two,,9876500001,,,,,,,,", "shared one,,+91 98765 00001,,,,,,,,", "Dash,dash@example.test,-,N/A,-,NA,nil,,,,", ",,,,,,,,,,"].join("\n"));
  const { fresh, here, bad } = await look(id);
  assert.deepEqual(fresh.map((g) => [g.row, g.name]), [[2, "New One"], [9, "Shared One"], [10, "Shared Two"], [12, "Dash"]]);
  assert.deepEqual(here.map((g) => [g.row, g.told.map((t) => t.text)]), [[3, ["Old Friend, with no job yet"]]]);
  assert.deepEqual(bad.map((b) => [b.row, b.why]), [[4, "Enter their name."], [5, "Enter an email or a phone number."], [6, "Enter a valid email address."], [7, "Enter the years of experience as a number from 0 to 60, such as 6.5."], [8, "The same person as in row 2."], [11, "The same person as in row 9."]]);
  await save(id, [3, 4, 99]);
  assert.deepEqual((await d.query<{ name: string }>(`SELECT name FROM "Prospect" ORDER BY name`)).map((x) => x.name), ["Dash", "New One", "Old Again", "Old Friend", "Shared One", "Shared Two"], "a ticked one is added, a refused one never");
  const done = (await asHome(() => candidateImport(hr, id)))!;
  assert.deepEqual([done.status, done.made, done.left, done.refused], ["DONE", 5, 0, 6]);
  const kept = await d.query(`SELECT state, file FROM "ImportBatch" WHERE id = '${id}'`);
  assert.ok(!/New One|example\.test|Nameless/i.test(JSON.stringify(kept)), "no name or email stays behind");
});

test("a limited reader is told only that the details are in use (BR-2)", opts, async () => {
  await asHome(() => addProspect(actor, (() => { const f = new FormData(); for (const [k, v] of Object.entries({ name: "Old Friend", email: "old@example.test", source: "x", agreed: "yes" })) f.set(k, v); return f; })()));
  const id = await start(`${HEAD}\nOld Again,old@example.test,,,,,,,,,`, { openingId: job });
  assert.deepEqual((await look(id, made({ openings: [job] }))).here.map((g) => g.told.map((t) => [t.text, t.href])), [[[null, null]]]);
});

test("only whoever uploaded it, and still may add there, opens it", opts, async () => {
  const [waiting, jobs] = [await start(`${HEAD}\nA,a@example.test,,,,,,,,,`), await start(`${HEAD}\nB,b@example.test,,,,,,,,,`, { openingId: job })];
  const opens = (u: SessionUser, id: string) => asHome(async () => !!(await candidateImport(u, id)));
  assert.deepEqual([await opens(hr, waiting), await opens(hr, jobs)], [true, true]);
  assert.deepEqual([await opens(made({ openings: [job] }), waiting), await opens(made({ openings: [job] }), jobs)], [false, true]);
  assert.deepEqual([await opens(made({ openings: null }), waiting), await opens(made({ openings: null, levels: { OPENINGS: "SEE" } }), waiting)], [true, false]);
  assert.equal(await opens({ ...hr, id: "neha" }, waiting), false, "another person in HR");
  assert.equal(await runAs("other", () => candidateImport(hr, waiting)), null);
  for (const work of [() => previewCandidates({ ...hr, id: "neha" }, waiting), () => confirmCandidates({ ...hr, id: "neha" }, actor, waiting, "x", []), () => cancelCandidates({ ...hr, id: "neha" }, actor, waiting)]) await refused(asHome<Promise<unknown>>(work), /moved on/);
});

test("a file for the other upload, an empty one, or one without the columns is turned away with the reason", opts, async () => {
  for (const [csv, why] of [["Name,Roll Number,Email\nAsha,R1,a@example.test", /students.*Student/i], ["", /nothing in this file|empty/i], [HEAD, /no people/], ["Colour,Size\nRed,4", /column.*name/i], ["Name,City\nAsha,Pune", /email or.*phone/i]] as const) await assert.rejects(start(csv), (e: Error) => { assert.match(e.message, why, csv); return true; });
  await refused(start(`${HEAD}\nA,a@example.test,,,,,,,,,`, { agreed: false }), /Tick the box/);
  await refused(start(`${HEAD}\nA,a@example.test,,,,,,,,,`, { source: "" }), /how they came/);
  await refused(start(`${HEAD}\nA,a@example.test,,,,,,,,,`, { openingId: "nothing" }), /not found/);
  assert.equal(await count("ImportBatch"), 0);
});

test("headings as a job portal writes them, under a title row; pay is never read", opts, async () => {
  const id = await start(["Downloaded candidates", "Name of the Candidate,Email ID,Phone Number,Total Experience,Curr. Company name,Curr. Company Designation,Current Location,Notice period,Annual Salary", "Asha Rao,asha.r@example.test,919876500011,5 Year(s) 6 Month(s),Acme,Analyst,Pune,2 Months,1200000"].join("\n"));
  const [g] = (await look(id)).fresh;
  assert.deepEqual([g.name, g.email, g.phone, g.years, g.company, g.title, g.city, g.noticeDays], ["Asha Rao", "asha.r@example.test", "919876500011", 5.5, "Acme", "Analyst", "Pune", 60]);
  assert.ok(!JSON.stringify(g).includes("1200000"));
});

test("our own template comes back in, as Excel", opts, async () => {
  const id = await start(await writeSheet([...TEMPLATE.columns], [[...TEMPLATE.example]]), { name: "experienced.xlsx" });
  const { fresh, bad } = await look(id);
  assert.deepEqual([fresh.length, bad], [1, []]);
});

test("the file is sealed, gone when cancelled or saved, and after 7 days", opts, async () => {
  const one = await start(`${HEAD}\nSecret Name,secret@example.test,,,,,,,,,`), two = await start(`${HEAD}\nB,b@example.test,,,,,,,,,`);
  assert.ok(!(await d.query<{ t: string }>(`SELECT encode(file, 'escape') || state::text AS t FROM "ImportBatch" WHERE id = '${one}'`))[0].t.includes("Secret"));
  await asHome(() => cancelCandidates(hr, actor, one));
  assert.equal(await asHome(() => candidateImport(hr, one)), null);
  await save(two);
  assert.equal((await d.query<{ n: number }>(`SELECT count(*)::int AS n FROM "ImportBatch" WHERE file IS NOT NULL`))[0].n, 0);
  await refused(save(two), /moved on/);
  const old = await start(`${HEAD}\nC,c@example.test,,,,,,,,,`);
  await asHome(() => purgeImports(new Date(Date.now() + 8 * 86_400_000)));
  assert.equal(await asHome(() => candidateImport(hr, old)), null);
});

test("what changed since the check is checked again; a job that closed takes nobody", opts, async () => {
  const id = await start(`${HEAD}\nA,a@example.test,,,,,,,,,`, { openingId: job }), { digest } = await look(id);
  await asHome(() => addProspect(actor, (() => { const f = new FormData(); for (const [k, v] of Object.entries({ name: "A", email: "a@example.test", source: "x", agreed: "yes" })) f.set(k, v); return f; })()));
  await refused(asHome(() => confirmCandidates(hr, actor, id, digest, [])), /changed since/);
  await asHome(() => setOpeningState(actor, job, "CLOSED"));
  await refused(save(id, [2]), /closed/);
  await asHome(() => setOpeningState(actor, job, "OPEN"));
  await save(id, [2]);
  assert.equal(await count("Application"), 1);
});

test("saved twice at once is saved once; the 12 months run from the day they were said to agree", opts, async () => {
  const id = await start(`${HEAD}\nA,a@example.test,,,,,,,,,`), { digest } = await look(id);
  const later = { ...actor, today: addDays(actor.today, 3) };
  const r = await Promise.allSettled([1, 2, 3].map(() => asHome(() => confirmCandidates(hr, later, id, digest, []))));
  assert.deepEqual([r.filter((x) => x.status === "fulfilled").length, await count("Prospect")], [1, 1]);
  const p = await asHome(() => prisma.prospect.findFirstOrThrow());
  assert.equal(p.deleteOn.toISOString().slice(0, 10), `${Number(actor.today.slice(0, 4)) + 1}${actor.today.slice(4)}`);
});

test("a student file is never sent to Experienced, whichever way it writes the roll number", () => {
  assert.deepEqual([["name", "roll no", "company"], ["name", "roll number", "experience"], ["name", "email", "experience"], ["name", "email"]].map(looksExperienced), [false, false, true, false]);
});
