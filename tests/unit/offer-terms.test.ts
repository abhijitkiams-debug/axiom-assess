// offer-and-join task 1: states, dates and the typed name. No database.
import { test } from "node:test";
import assert from "node:assert/strict";
import { todayIn } from "../../src/lib/people/fields";
import { can, OFFER_STATES, sameName, stateOn, unready, type Action } from "../../src/lib/offers/terms";

test("an offer is open until midnight on its last day where the company is, not where the server is", () => {
  const sent = { state: "SENT" as const, answerBy: "2027-01-05" };
  assert.equal(stateOn(sent, todayIn("Asia/Kolkata", new Date("2027-01-05T18:29:59Z"))), "SENT"); // 23:59:59 in India
  assert.equal(stateOn(sent, todayIn("Asia/Kolkata", new Date("2027-01-05T18:30:00Z"))), "EXPIRED"); // midnight
  assert.equal(stateOn({ state: "ACCEPTED", answerBy: "2027-01-05" }, "2027-02-01"), "ACCEPTED", "only an unanswered one expires");
  assert.equal(stateOn({ state: "DRAFT", answerBy: "2027-01-05" }, "2027-02-01"), "DRAFT");
});

test("each change is possible from these states and no others", () => {
  const from: Record<Action, string[]> = {
    edit: ["DRAFT"], submit: ["DRAFT"], approve: ["WAITING"], sendBack: ["WAITING"], extend: ["SENT", "EXPIRED"], answer: ["SENT"],
    revise: ["SENT", "ACCEPTED", "EXPIRED"], withdraw: ["DRAFT", "WAITING", "SENT", "ACCEPTED", "EXPIRED"],
    prepare: ["ACCEPTED"], join: ["ACCEPTED"], follow: ["ACCEPTED", "JOINED"], appoint: ["JOINED"],
    pay: ["DRAFT", "SENT", "ACCEPTED", "JOINED"],
  };
  for (const [action, states] of Object.entries(from)) for (const s of OFFER_STATES) assert.equal(can(action as Action, s), states.includes(s), `${action} from ${s}`);
});

test("the typed name matches whatever its case, spacing or way of writing an accent, and nothing else", () => {
  assert.ok(sameName(" priya  NAIR ", "Priya Nair"));
  assert.ok(sameName("Jose\u0301 Dias", "Jos\u00e9 Dias"));
  assert.ok(!sameName("Priya", "Priya Nair"));
  assert.ok(!sameName("Jose Dias", "José Dias"));
  assert.ok(!sameName("", ""));
});

test("what still stops an offer from being submitted is named", () => {
  const good = { title: "Analyst", employmentType: "PERMANENT" as const, joinOn: "2027-01-12", answerBy: "2027-01-05", letterId: "f" };
  assert.equal(unready(good, "2026-12-26"), null);
  assert.match(unready({ ...good, title: " " }, "2026-12-26")!, /job title/i);
  assert.match(unready({ ...good, employmentType: null }, "2026-12-26")!, /employment type/i);
  assert.match(unready({ ...good, joinOn: null }, "2026-12-26")!, /joining date/i);
  assert.match(unready({ ...good, answerBy: null }, "2026-12-26")!, /last day to answer/i);
  assert.match(unready({ ...good, letterId: null }, "2026-12-26")!, /letter/i);
  assert.match(unready({ ...good, answerBy: "2027-01-13" }, "2026-12-26")!, /after the joining date/i);
  assert.equal(unready({ ...good, answerBy: "2027-01-12" }, "2026-12-26"), null, "the same day is fine");
  assert.match(unready(good, "2027-01-06")!, /passed/i);
});
