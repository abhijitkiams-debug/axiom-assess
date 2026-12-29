// time-and-exit FR-B14: leave asked for during notice needs HR as well as the manager.
import "../helpers/server-only.cjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/db";
import { answer, ask, waitingFor } from "../../src/lib/leave/requests";
import { openExit } from "../../src/lib/exit/exits";
import { setLeaving } from "../../src/lib/people/changes";
import { admin, as, form, HR, hrPune, leaveWorld, NOW, type World } from "../helpers/leave";
import { asHome, peopleDb } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>, w: World;
before(async () => { if (hasTestDb) { d = await peopleDb(); w = await asHome(() => leaveWorld(d)); } });
after(async () => d?.close());
const t = (name: string, fn: () => Promise<void>) => test(name, opts, () => asHome(fn));
const state = async (id: string) => (await prisma.leaveRequest.findUniqueOrThrow({ where: { id } })).state;
const has = async (v: Awaited<ReturnType<typeof as>>, id: string) => (await waitingFor(v)).find((r) => r.id === id);

t("on notice: the manager's yes goes on to HR at once, and HR's yes is the answer", async () => {
  await setLeaving(HR, w.ids.dev, (await prisma.employee.findUniqueOrThrow({ where: { id: w.ids.dev } })).version, { noticeFrom: NOW, lastDay: "2027-07-30", reason: "Resigned" });
  const id = await ask(await as("dev"), form(w.types.casual, "2027-06-07"));
  assert.equal((await has(await as("mira"), id))?.leaving, true);
  assert.deepEqual(await answer(await as("mira"), [id], true), { done: 1, toHr: 1, refused: [] });
  assert.equal(await state(id), "WAITING");
  assert.equal(await has(await as("mira"), id), undefined, "it left the manager's list");
  assert.equal((await has(await admin(), id))?.agreedBy, "mira");
  assert.equal((await waitingFor(await hrPune(), true)).length, 0);
  assert.match((await answer(await as("mira"), [id], true)).refused[0].why, /HR answers next/);
  assert.match((await answer(await as("ceo"), [id], true)).refused[0].why, /HR answers next/);
  assert.deepEqual(await answer(await admin(), [id], true), { done: 1, toHr: 0, refused: [] });
  assert.equal(await state(id), "APPROVED");
});

t("the manager's no is a no; HR may answer first; for everyone else nothing changes", async () => {
  const no = await ask(await as("dev"), form(w.types.casual, "2027-06-08"));
  await answer(await as("mira"), [no], false, "Handover");
  assert.equal(await state(no), "DECLINED");
  const first = await ask(await as("dev"), form(w.types.casual, "2027-06-09"));
  await answer(await admin(), [first], true);
  assert.equal(await state(first), "APPROVED");
  const other = await ask(await as("bala"), form(w.types.casual, "2027-06-07"));
  assert.deepEqual(await answer(await as("mira"), [other], true), { done: 1, toHr: 0, refused: [] });
  assert.equal(await state(other), "APPROVED");
});

t("a resignation that HR hasn't confirmed counts too; an exit HR is preparing doesn't, or it would show (BR-8)", async () => {
  const period = async (id: string) => (await prisma.employmentPeriod.findFirstOrThrow({ where: { employeeId: id } })).id;
  await prisma.exit.create({ data: { periodId: await period(w.ids.bala), kind: "RESIGNED", askedLastDay: new Date("2027-07-01"), reason: "PAY", createdById: "u-bala" } });
  await openExit(await admin(), w.ids.chitra, { kind: "DISMISSED", note: "" });
  const [a, b] = [await ask(await as("bala"), form(w.types.casual, "2027-06-14")), await ask(await as("chitra"), form(w.types.casual, "2027-06-14"))];
  assert.equal((await answer(await as("mira"), [a, b], true)).toHr, 1);
  assert.deepEqual([await state(a), await state(b)], ["WAITING", "APPROVED"]);
});
