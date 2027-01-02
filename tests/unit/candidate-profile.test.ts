// apply-page task 10: one shape of a profile, from whoever it is (AC-10).
import { test } from "node:test";
import assert from "node:assert/strict";
import { formOf, type Sent } from "../../src/lib/candidates/form";
import { filled, fromKept, fromSent, fromStudent, sectionsOf } from "../../src/lib/candidates/profile";

const form = formOf([], null);
const sent: Sent = {
  kind: "EXPERIENCED", facts: { years: 6.5, company: "Old Co", title: "Accountant", city: "Pune", noticeDays: 91 }, note: "Hello", expectedPay: 900000,
  profile: { headline: "GST", skills: ["GST"], notice: "MORE", jobs: [{ title: "Accountant", company: "Old Co", from: "2020-04", about: "Books" }, { title: "Clerk", company: "First Co", from: "2018-01", to: "2020-03" }], education: [{ level: "Graduate", subject: "Commerce", institute: "Some Institute", from: 2014, to: 2017, marks: "78%" }], languages: [{ name: "Hindi", level: "Fluent", read: true, speak: true }] },
  answers: [{ id: "q", words: "Own a bike?", kind: "YESNO", value: false }],
};
const who = { name: "Ravi Menon", email: "ravi@example.test", phone: "98765 43210" };
const titles = (p: Parameters<typeof sectionsOf>[0]) => sectionsOf(p).map((s) => s.title);

test("what they typed and what HR opens read the same", () => {
  const typed = fromSent(who, sent, "ravi.pdf", form);
  const kept = fromKept({ ...who, link: null, note: sent.note, ...sent.facts, kind: sent.kind, profile: sent.profile, answers: sent.answers, updated: null }, { form, pay: 900000, resume: null });
  assert.deepEqual(titles(typed), ["Headline", "Key skills", "Employment", "Education", "Work they’re looking for", "Languages", "Note", "Answers"]);
  assert.deepEqual(sectionsOf(kept), sectionsOf(typed));
  assert.deepEqual([typed.title, typed.company, typed.city, typed.years, typed.notice], ["Accountant", "Old Co", "Pune", "6.5 years", "More than 3 months"]);
});

test("entries say when, and an open end reads as present", () => {
  const jobs = sectionsOf(fromSent(who, sent, "ravi.pdf", form)).find((s) => s.key === "jobs")!;
  assert.ok("entries" in jobs);
  assert.deepEqual(jobs.entries.map((e) => [e.title, e.sub, e.when]), [["Accountant", "Old Co", "Apr 2020 to present"], ["Clerk", "First Co", "Jan 2018 to Mar 2020"]]);
});

test("expected pay shows only where it is given to the page", () => {
  const p = fromKept({ ...who, link: null, note: null, ...sent.facts, kind: sent.kind, profile: sent.profile, answers: null, updated: null }, { form, pay: null, resume: null });
  assert.ok(!JSON.stringify(sectionsOf(p)).match(/alary/));
});

test("empty sections aren't there, and the ring counts what was asked", () => {
  const bare = fromKept({ ...who, link: null, note: null, years: null, company: null, title: null, city: null, noticeDays: null, kind: null, profile: null, answers: null, updated: null }, { form, pay: null, resume: null });
  assert.deepEqual(sectionsOf(bare), []);
  assert.ok(filled(bare) > 0 && filled(bare) < 50, String(filled(bare)));
  const all = { ...fromSent(who, sent, "ravi.pdf", form), asked: ["resume", "city", "years", "notice", "headline", "skills", "jobs", "education"] };
  assert.equal(filled(all), 100);
});

test("a student's own profile takes the same shape, and odd kept data breaks nothing", () => {
  const p = fromStudent({ ...who, updated: null }, { phone: "1", summary: "Keen", links: ["https://github.com/x"], skills: ["C"], education: [{ institution: "Some College", degree: "B.Tech", field: "CS", startYear: 2022, endYear: 2026, score: "8.1" }], experience: [{ organisation: "Lab", title: "Intern", start: "May 2025", end: "", description: "" }] }, null);
  assert.deepEqual(titles(p), ["Key skills", "Employment", "Education", "Summary"]);
  assert.deepEqual(p.links, ["https://github.com/x"]);
  const odd = fromKept({ ...who, link: null, note: null, years: null, company: null, title: null, city: null, noticeDays: null, kind: "FRESHER", profile: { jobs: "x", skills: 5, education: [null, 3] } as never, answers: "no" as never, updated: null }, { form, pay: null, resume: null });
  assert.deepEqual(sectionsOf(odd), []);
});

test("the share can be given, and someone who may not see the email isn't shown less filled in", () => {
  const p = fromSent(who, sent, "ravi.pdf", form), asked = ["contact"];
  assert.equal(filled({ ...p, asked, share: 40 }), 40);
  assert.equal(filled({ ...p, asked, email: null }), 100);
});
