import { test } from "node:test";
import assert from "node:assert/strict";
import type { Levels, Tick } from "../../src/lib/modules";
import { checksDocuments, makesAppointments, makesOffers, mayDo, offerModule, readsFile } from "../../src/lib/offers/reach";
import type { Action } from "../../src/lib/offers/terms";
import type { Role } from "../../src/lib/session";

const KINDS = ["LETTER", "SIGNED", "DOCUMENT", "APPOINTMENT", "APPOINTMENT_SIGNED"];
const staff = (levels: Levels, ticks: Tick[] = []) => ({ role: "STAFF" as Role, staff: { role: "r", levels, ticks, organisations: null, openings: null, allMandates: false } });
const reads = (u: Parameters<typeof readsFile>[0]) => KINDS.filter((k) => readsFile(u, k));

test("HR and Company Admin open and make everything on an offer", () => {
  for (const role of ["HR", "SUPER_ADMIN"] as Role[]) {
    assert.deepEqual(reads({ role }), KINDS);
    assert.ok(makesOffers({ role }) && makesAppointments({ role }) && checksDocuments({ role }));
  }
});

test("a letter says the salary: without its tick a company-made role neither opens nor makes one", () => {
  const both: Levels = { OFFERS: "MANAGE", JOINING: "MANAGE" };
  assert.deepEqual(reads(staff(both)), []);
  assert.ok(!makesOffers(staff(both)) && !makesAppointments(staff(both)) && !checksDocuments(staff(both)));
  assert.deepEqual(reads(staff(both, ["SALARY"])), ["LETTER", "SIGNED", "APPOINTMENT", "APPOINTMENT_SIGNED"]);
  assert.deepEqual(reads(staff(both, ["PAPERS"])), ["DOCUMENT"]);
  assert.deepEqual(reads(staff({ OFFERS: "SEE" }, ["SALARY", "PAPERS"])), ["LETTER", "SIGNED"]);
  assert.deepEqual(reads(staff({ JOINING: "SEE" }, ["SALARY", "PAPERS"])), ["DOCUMENT", "APPOINTMENT", "APPOINTMENT_SIGNED"]);
});

test("looking isn't making, and a tick alone opens nothing", () => {
  assert.ok(!makesOffers(staff({ OFFERS: "SEE" }, ["SALARY"])) && makesOffers(staff({ OFFERS: "MANAGE" }, ["SALARY"])));
  assert.ok(!checksDocuments(staff({ JOINING: "SEE" }, ["PAPERS"])) && checksDocuments(staff({ JOINING: "MANAGE" }, ["PAPERS"])));
  assert.deepEqual(reads(staff({}, ["SALARY", "PAPERS"])), []);
  for (const role of ["INTERVIEWER", "VIEWER", "COLLEGE_ADMIN", "RECRUITER", "CANDIDATE", "EMPLOYEE"] as Role[]) assert.deepEqual(reads({ role }), [], role);
});

test("a company-made role prepares and never approves, whatever it is given", () => {
  const ALL: Action[] = ["edit", "submit", "approve", "sendBack", "extend", "answer", "revise", "withdraw", "pay", "prepare", "join", "follow", "appoint"];
  const does = (u: Parameters<typeof mayDo>[0]) => ALL.filter((a) => mayDo(u, a));
  assert.deepEqual(does({ role: "HR" }), ALL);
  assert.deepEqual(does(staff({ OFFERS: "MANAGE", JOINING: "MANAGE" }, ["SALARY", "PAPERS", "DOWNLOADS"])), ALL.filter((a) => a !== "approve" && a !== "sendBack"));
  assert.deepEqual(does(staff({ OFFERS: "MANAGE", JOINING: "SEE" })), ["submit", "extend", "answer", "withdraw"]);
  assert.deepEqual(does(staff({ OFFERS: "SEE", JOINING: "MANAGE" })), ["prepare", "join", "follow"]);
  assert.deepEqual(does(staff({ OFFERS: "SEE", JOINING: "SEE" }, ["SALARY", "PAPERS"])), []);
});

test("an offer opens by Offers, or by Joining for who has only that", () => {
  assert.equal(offerModule({ role: "HR" }), "OFFERS");
  assert.equal(offerModule(staff({ OFFERS: "SEE", JOINING: "MANAGE" })), "OFFERS");
  assert.equal(offerModule(staff({ JOINING: "SEE" })), "JOINING");
});
