// agent-chases task 3: from when each kind is asked about, and every word of it as the owner approved it (AC-1, AC-5, FR-C1 to C4, DESIGN section 3).
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Row } from "../../src/lib/home/lines";
import { digits, firstName, KINDS, pageOf, ripe, textOf, whatsapp, words, type Kind, type Open } from "../../src/lib/agent/words";

const TODAY = "2027-01-05";
const row = (since: string, late = false, word = "Since"): Row => ({ id: "r", what: "Secret Name", detail: "Secret detail", who: "x", since, word, late, lateBy: 0, href: "/x" });
const one = (kind: Kind, x: Partial<Open> = {}): Open => ({ kind, day: "2027-01-04", staff: true, ...x });
const ALL = Object.keys(KINDS) as Kind[];

test("each kind is asked about from its own day", () => {
  for (const k of ["documents", "items", "scorecards", "nobody"] as const) assert.deepEqual([ripe(k, row("2027-01-04"), TODAY), ripe(k, row("2027-01-04", true), TODAY)], ["no", "ask"], k);
  for (const k of ["joining", "policies", "exits"] as const) assert.deepEqual([ripe(k, row("2027-01-06"), TODAY), ripe(k, row(TODAY), TODAY), ripe(k, row("2026-12-01", true), TODAY)], ["no", "ask", "ask"], k);
  for (const k of ["signins", "times", "mandates", "stages", "verifications", "expiring"] as const) assert.equal(ripe(k, row(TODAY), TODAY), "ask", k);
  assert.deepEqual(["2027-01-08", "2027-01-07", "2027-01-05", "2027-01-04"].map((d) => ripe("unanswered", row(d), TODAY)), ["no", "ask", "ask", "over"], "two days before the last day, and not after it");
  assert.deepEqual([ripe("jobs", row("2026-12-01", false, "Open since"), TODAY), ripe("jobs", row(TODAY, false, "Last day to apply"), TODAY), ripe("jobs", row("2027-01-04", true, "Last day to apply"), TODAY)], ["no", "no", "ask"]);
});

test("every wording, for one and for several", () => {
  const say = (kind: Kind, n: number, staff = true) => words(Array.from({ length: n }, () => one(kind, { staff }))).list.join("|");
  const TABLE: [Kind, boolean, string, string][] = [
    ["documents", false, "documents for your joining", "documents for your joining"],
    ["unanswered", false, "our offer, which waits for your answer until 4 January", "our offer, which waits for your answer until 4 January"],
    ["joining", true, "a task that is due", "3 tasks that are due"], ["exits", true, "a task that is due", "3 tasks that are due"],
    ["policies", true, "a policy to read and accept", "3 policies to read and accept"],
    ["items", true, "an item to confirm", "3 items to confirm"],
    ["times", false, "an interview time to say yes or no to", "3 interview times to say yes or no to"],
    ["scorecards", true, "a scorecard to fill in", "3 scorecards to fill in"],
    ["nobody", true, "your free hours for interviews", "your free hours for interviews"],
    ["jobs", true, "a job whose last day to apply has passed", "3 jobs whose last day to apply has passed"],
    ["mandates", true, "a mandate past its target date", "3 mandates past their target date"],
    ["stages", true, "somebody in a mandate who waits for the next step", "3 people in mandates who wait for the next step"],
    ["verifications", false, "a paper for your joining", "a paper for your joining"],
    ["expiring", false, "a paper to renew", "3 papers to renew"],
    ["expiring", true, "something in your record to bring up to date", "3 things in your record to bring up to date"],
  ];
  for (const [kind, staff, single, several] of TABLE) assert.deepEqual([say(kind, 1, staff), say(kind, 3, staff)], [single, several], kind);
  assert.deepEqual(ALL.filter((k) => k !== "signins" && !TABLE.some(([t]) => t === k)), [], "no kind without words");
  assert.equal(say("verifications", 1, true), "something in your record to bring up to date", "a manager isn't told that it is the police's");
});

test("joining and exit tasks are one thing, so nobody reads that somebody leaves", () => {
  assert.deepEqual(words([one("joining"), one("exits")]), { n: 2, list: ["2 tasks that are due"] });
  assert.deepEqual(words([one("exits")]), words([one("joining")]));
  assert.deepEqual(words([one("nobody"), one("nobody"), one("items")]), { n: 2, list: ["an item to confirm", "your free hours for interviews"] }, "hours are given once, for however many people");
});

test("the message, word for word", () => {
  const x = { from: "Meera Rao", company: "Example Ltd", base: "https://axiom.example" };
  assert.equal(textOf({ ...x, to: "Rahul Nair", open: [one("items"), one("policies")] }), "Hi Rahul, 2 things wait for you in Axiom: a policy to read and accept, and an item to confirm.\nPlease open https://axiom.example/my\nMeera, for Example Ltd");
  assert.equal(textOf({ ...x, from: "Dev", to: "Asha", open: [one("documents", { staff: false })] }), "Hi Asha, 1 thing waits for you at Example Ltd: documents for your joining.\nPlease open https://axiom.example/me/offer\nDev, for Example Ltd");
  assert.match(textOf({ ...x, to: "Rahul", open: [one("items"), one("policies"), one("joining")] }), /: a task that is due, a policy to read and accept, and an item to confirm\./);
});

test("it opens where it can be done", () => {
  const at = (...o: Open[]) => pageOf(o);
  assert.deepEqual([at(one("items")), at(one("policies")), at(one("items"), one("joining")), at(one("items"), one("policies"))], ["/my/tasks", "/my/documents", "/my/tasks", "/my"]);
  assert.deepEqual([at(one("exits", { desk: true })), at(one("exits", { desk: true }), one("exits"))], ["/my/desk", "/my"]);
  assert.deepEqual([at(one("times", { staff: false })), at(one("times")), at(one("scorecards"), one("nobody"))], ["/me", "/console/interviews", "/console/interviews"]);
  assert.deepEqual([at(one("documents", { staff: false }), one("unanswered", { staff: false })), at(one("documents", { staff: false }), one("times", { staff: false }))], ["/me/offer", "/me"]);
  assert.deepEqual([at(one("jobs")), at(one("stages"), one("mandates")), at(one("jobs"), one("mandates")), at(one("items"), one("jobs"))], ["/console/openings", "/console/mandates", "/console", "/my"]);
  assert.equal(at(one("expiring", { staff: false })), "/me/papers");
});

test("names as people write them", () => {
  assert.deepEqual(["Rahul Nair", "Asha", "S. Kumar", "K Ravi", "S.K. Rao", "  Meera   Rao ", "सीता देवी", "李 小龙", "Zoë 🎉"].map(firstName), ["Rahul", "Asha", "S. Kumar", "K Ravi", "S.K. Rao", "Meera", "सीता", "李 小龙", "Zoë"]);
});

test("the WhatsApp address carries the text whole, with and without a number", () => {
  for (const name of ["Tom & Jerry #1 50%+?", "Zoë 🎉", "सीता"]) {
    const text = textOf({ to: name, from: name, company: "A&B = C", base: "https://a.example", open: [one("items")] });
    for (const number of ["919876543210", null]) {
      const u = new URL(whatsapp(text, number));
      assert.deepEqual([u.origin, u.pathname, [...u.searchParams.keys()], u.searchParams.get("text"), u.hash], ["https://wa.me", `/${number ?? ""}`, ["text"], text, ""]);
    }
  }
});

test("a number needs its country code", () => {
  assert.deepEqual(["+91 98765 43210", "0091-98765-43210", "+91 (98765) 43210", "+44 20 7946 0958"].map(digits), ["919876543210", "919876543210", "919876543210", "442079460958"]);
  for (const bad of ["9876543210", "09876543210", "+91 098765 43210", "+91 9876", "+0 12345678", "call me", "", "+91 98765 43210 ext 4", "+1234567890123456"]) assert.equal(digits(bad), null, bad);
});

test("no message of any mix says what it must not, or gets long", () => {
  const BANNED = /secret|salary|pay\b|bank|pan\b|aadhaar|police|verif|leav|resign|exit|last day of|score of|sick|final|reminder|urgent|immediately/i;
  for (const staff of [true, false]) for (const a of ALL) for (const b of ALL) {
    const open = [a, b].filter((k) => k !== "signins").flatMap((k) => Array.from({ length: 12 }, () => one(k, { staff })));
    if (open.length) assert.doesNotMatch(textOf({ to: "Asha", from: "Dev", company: "Example Ltd", base: "https://axiom.example", open }), BANNED, `${a} ${b}`);
  }
  const all = ALL.filter((k) => k !== "signins").flatMap((k) => [one(k), one(k), one(k, { staff: false })]);
  assert.ok(textOf({ to: "A".repeat(60), from: "B".repeat(60), company: "C".repeat(100), base: "https://axiom.example", open: all }).length < 1000);
});
