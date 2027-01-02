// apply-page tasks 2 and 3: what the form asks, and what the server takes from a sent one.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkForm, FIELDS, formOf, offLimits, showAnswer, type Form, type Kind, type Setting } from "../../src/lib/candidates/form";

const T = "2027-01-15";
const set = (key: string, rule: Setting["rule"], more: Partial<Setting> = {}): Setting => ({ id: key, openingId: null, key, rule, words: null, hint: null, kind: null, choices: [], asks: null, place: 0, retiredAt: null, ...more });
const rule = (f: Form, key: string, kind: Kind) => f.fields[kind].find((x) => x.key === key)?.rule ?? "OFF";
const fresher = { kind: "FRESHER", city: "Pune", skills: ["Excel"], education: [{ level: "Graduate", institute: "Some Institute" }] };
const worked = { kind: "EXPERIENCED", city: "Pune", years: "6", months: "6", notice: "30", skills: ["GST", "gst", " Tally "], jobs: [{ title: "Accountant", company: "Acme", from: "2020-04" }], education: [{ level: "Graduate", institute: "Some Institute" }] };
const ok = (form: Form, sent: object) => { const r = checkForm(form, sent, T); assert.ok("data" in r, JSON.stringify(r)); return r.data; };
const errors = (form: Form, sent: unknown) => { const r = checkForm(form, sent, T); assert.ok("errors" in r, "it was taken"); return r.errors; };
const START = formOf([], null);

test("it starts as the spec says, for each kind", () => {
  const required = (k: Kind) => START.fields[k].filter((f) => f.rule === "REQUIRED").map((f) => f.key).sort();
  assert.deepEqual(required("FRESHER"), ["city", "education", "skills"]);
  assert.deepEqual(required("EXPERIENCED"), ["city", "education", "jobs", "notice", "skills", "years"]);
  for (const k of ["years", "notice", "expectedPay"]) assert.equal(rule(formOf([set(k, "REQUIRED")], null), k, "FRESHER"), "OFF", k);
  for (const k of ["expectedPay", "permit", "careerBreak"]) assert.equal(rule(START, k, "EXPERIENCED"), "OFF", k);
  assert.equal(rule(formOf([set("jobs", "REQUIRED")], null), "jobs", "FRESHER"), "OPTIONAL", "nobody is asked for a job they never had");
  assert.equal(rule(formOf([], { id: "j", takes: null }), "wanted", "FRESHER"), "OFF", "on a job, the job says it");
});

test("the company's settings lie over that, and the job's over both", () => {
  const rows = [set("projects", "REQUIRED"), set("skills", "OFF"), set("skills", "REQUIRED", { openingId: "j" }), set("nonsense", "REQUIRED"), set("q1", "OPTIONAL", { words: "Own a bike?", kind: "YESNO", place: 2 }), set("q0", "REQUIRED", { words: "Why us?", kind: "TEXT", place: 1 }),
    set("q1", "REQUIRED", { openingId: "j" }), set("q2", "OPTIONAL", { openingId: "j", words: "Tally?", kind: "ONE", choices: ["Yes", "Some"] }), set("old", "REQUIRED", { words: "Gone", kind: "TEXT", retiredAt: new Date() }), set("off", "OFF", { words: "Off", kind: "TEXT" })];
  const all = formOf(rows, null), job = formOf(rows, { id: "j", takes: "EXPERIENCED" }), other = formOf(rows, { id: "k", takes: null });
  assert.equal(rule(all, "projects", "FRESHER"), "REQUIRED");
  assert.deepEqual([all, job, other].map((f) => rule(f, "skills", "FRESHER")), ["OFF", "REQUIRED", "OFF"]);
  assert.deepEqual(all.questions.map((q) => [q.key, q.rule]), [["q0", "REQUIRED"], ["q1", "OPTIONAL"]]);
  assert.deepEqual(job.questions.map((q) => [q.key, q.rule]), [["q0", "REQUIRED"], ["q1", "REQUIRED"], ["q2", "OPTIONAL"]]);
  assert.deepEqual([all.kinds, job.kinds], [["FRESHER", "EXPERIENCED"], ["EXPERIENCED"]]);
});

test("a fresher and somebody with experience are taken, tidied, with the facts HR filters by", () => {
  const f = ok(START, fresher);
  assert.deepEqual([f.kind, f.facts], ["FRESHER", { years: null, company: null, title: null, city: "Pune", noticeDays: null }]);
  const e = ok(START, { ...worked, jobs: [{ title: "Clerk", company: "Old Co", from: "2016-01", to: "2020-03" }, {}, ...worked.jobs], evil: "<script>", salary: 5 });
  assert.deepEqual(e.facts, { years: 6.5, company: "Acme", title: "Accountant", city: "Pune", noticeDays: 30 });
  assert.deepEqual(e.profile.skills, ["GST", "Tally"]);
  assert.deepEqual((e.profile.jobs as { company: string }[]).map((j) => j.company), ["Acme", "Old Co"], "newest first, the empty one left out");
  assert.ok(!JSON.stringify(e).includes("script") && !("salary" in e.profile));
  const s = ok(START, { ...worked, notice: "SERVING", lastDay: "2027-01-25" });
  assert.deepEqual([s.facts.noticeDays, s.profile.lastDay], [10, "2027-01-25"]);
  assert.deepEqual(ok(START, { ...fresher, years: "9", expectedPay: "900000" }).facts.years, null, "what isn't asked isn't kept");
});

test("whatever is missing or wrong is said at its own field", () => {
  assert.deepEqual(Object.keys(errors(START, { kind: "EXPERIENCED" })).sort(), ["city", "education", "jobs", "notice", "skills", "years"]);
  assert.deepEqual(Object.keys(errors(START, {})), ["kind"]);
  assert.deepEqual(Object.keys(errors(formOf([], { id: "j", takes: "EXPERIENCED" }), { ...worked, kind: "FRESHER" })), ["kind"]);
  const bad = (more: object) => Object.keys(errors(START, { ...worked, ...more }));
  assert.deepEqual(bad({ jobs: [{ company: "Acme", from: "2020-04" }] }), ["jobs.0.title"]);
  assert.deepEqual(bad({ jobs: [{ title: "A", company: "B", from: "2020-04", to: "2019-01" }] }), ["jobs.0.to"]);
  assert.deepEqual(bad({ jobs: [{ title: "A", company: "B", from: "2030-04" }] }), ["jobs.0.from"]);
  assert.deepEqual(bad({ education: [{ level: "Wizard", institute: "x" }] }), ["education.0.level"]);
  assert.deepEqual(bad({ years: "61" }), ["years"]);
  assert.deepEqual(bad({ months: "12" }), ["years"]);
  assert.deepEqual(bad({ notice: "7" }), ["notice"]);
  assert.deepEqual(bad({ notice: "SERVING", lastDay: "2026-12-01" }), ["lastDay"]);
  assert.deepEqual(bad({ headline: "x".repeat(251) }), ["headline"]);
  assert.deepEqual(bad({ skills: Array(21).fill(0).map((_, i) => `s${i}`) }), ["skills"]);
  assert.deepEqual(bad({ achievements: [{ kind: "Certificate", title: "x", link: "javascript:alert(1)" }] }), ["achievements.0.link"]);
  for (const nonsense of [null, 5, "x", [], { ...worked, jobs: "x" }, { ...worked, jobs: [5, null] }, { ...worked, skills: [{}] }, { ...worked, city: { a: 1 } }]) assert.ok("errors" in checkForm(START, nonsense, T), JSON.stringify(nonsense));
});

test("each kind of question is asked, checked, and kept with its words", () => {
  const q = (key: string, kind: string, more: Partial<Setting> = {}) => set(key, "REQUIRED", { words: `${key}?`, kind, ...more });
  const form = formOf([q("t", "TEXT"), q("l", "LONG"), q("n", "NUMBER"), q("d", "DATE"), q("y", "YESNO"), q("o", "ONE", { choices: ["A", "B"] }), q("m", "MANY", { choices: ["A", "B", "C"] }), q("x", "TEXT", { asks: "EXPERIENCED" })], null);
  const given = { t: " hi ", l: "a\nb", n: "1,200.5", d: "2026-05-01", y: "no", o: "B", m: ["C", "A"] };
  const { answers } = ok(form, { ...fresher, answers: { ...given, extra: "x" } });
  assert.deepEqual(answers.map((a) => [a.id, a.words, a.value]), [["t", "t?", "hi"], ["l", "l?", "a\nb"], ["n", "n?", 1200.5], ["d", "d?", "2026-05-01"], ["y", "y?", false], ["o", "o?", "B"], ["m", "m?", ["A", "C"]]]);
  assert.deepEqual(answers.map(showAnswer), ["hi", "a\nb", "1,200.5", "1 May 2026", "No", "B", "A, C"]);
  assert.deepEqual(Object.keys(errors(form, { ...fresher, answers: {} })), ["t", "l", "n", "d", "y", "o", "m"].map((k) => `answers.${k}`));
  for (const [k, v] of Object.entries({ n: "many", d: "2026-02-30", y: "maybe", o: "D", m: ["A", "D"], t: "x".repeat(301) })) assert.deepEqual(Object.keys(errors(form, { ...fresher, answers: { ...given, [k]: v } })), [`answers.${k}`]);
  assert.deepEqual(ok(formOf([set("t", "OPTIONAL", { words: "t?", kind: "TEXT" })], null), fresher).answers, []);
});

test("expected pay is kept apart, and only when asked", () => {
  const form = formOf([set("expectedPay", "REQUIRED")], null), r = ok(form, { ...worked, expectedPay: "9,00,000" });
  assert.equal(r.expectedPay, 900000);
  assert.ok(!JSON.stringify(r.profile).includes("900000"));
  assert.equal(ok(START, { ...worked, expectedPay: "900000" }).expectedPay, null);
  assert.deepEqual(Object.keys(errors(form, { ...worked, expectedPay: "lots" })), ["expectedPay"]);
});

test("a question on what we don't ask is refused, and ordinary ones aren't", () => {
  for (const w of ["What is your date of birth?", "Your DOB", "Gender", "Are you married?", "Marital status", "Religion", "Which caste or category?", "Any disability?", "Aadhaar number", "PAN number", "PAN card", "Bank account number", "Home address", "Are you pregnant?", "Any health problems?", "Upload your photo", "How old are you?", "Your age"]) assert.ok(offLimits(w), w);
  for (const w of ["Do you own a bike?", "Which languages do you speak?", "Have you managed a team?", "Can you manage a panel of auditors?", "Which Excel functions do you use most?", "Have you worked with banks?", "Which company did you like the most?", "Can you start in two weeks?"]) assert.equal(offLimits(w), null, w);
});

test("every field has a name, a step and a way to be asked", () => {
  assert.equal(new Set(FIELDS.map((f) => f.key)).size, FIELDS.length);
  for (const f of FIELDS) assert.ok(f.label && f.step >= 0 && f.step <= 2 && (f.shape !== "list" || f.parts!.length > 0), f.key);
});
