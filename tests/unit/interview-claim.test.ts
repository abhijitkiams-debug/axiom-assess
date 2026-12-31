import { test } from "node:test";
import assert from "node:assert/strict";
import { claimBooking, releaseClaim } from "../../src/lib/interview-claim";

const key = { roundId: "r1", studentId: "s1" };
const data = { interviewerId: "i1", startsAt: new Date("2026-12-20T10:00:00Z"), minutes: 45, createdById: "hr1" };

function fakeDb(row: Record<string, unknown> | null, opts: { createThrows?: string; updated?: number } = {}) {
  const calls: { op: string; arg: unknown }[] = [];
  const db = {
    interviewBooking: {
      findUnique: async (arg: unknown) => { calls.push({ op: "findUnique", arg }); return row; },
      create: async (arg: unknown) => { calls.push({ op: "create", arg }); if (opts.createThrows) throw Object.assign(new Error("x"), { code: opts.createThrows }); return { id: "new1" }; },
      updateMany: async (arg: unknown) => { calls.push({ op: "updateMany", arg }); return { count: opts.updated ?? 1 }; },
      delete: async (arg: unknown) => { calls.push({ op: "delete", arg }); return {}; },
      update: async (arg: unknown) => { calls.push({ op: "update", arg }); return {}; },
    },
  };
  return { db, calls };
}

test("claimBooking: a new student gets a BOOKED row before any Google call; release deletes it", async () => {
  const { db, calls } = fakeDb(null);
  const c = await claimBooking(db, key, data);
  assert.ok(!("error" in c) && c.id === "new1");
  const created = calls.find((x) => x.op === "create")!.arg as { data: Record<string, unknown> };
  assert.equal(created.data.status, "BOOKED");
  assert.equal(created.data.eventId, null);
  await releaseClaim(db, c as never);
  assert.deepEqual(calls.at(-1), { op: "delete", arg: { where: { id: "new1" } } });
});

test("claimBooking: a concurrent first booking (unique clash) is refused", async () => {
  const { db } = fakeDb(null, { createThrows: "P2002" });
  const c = await claimBooking(db, key, data);
  assert.ok("error" in c && /already has an interview/.test(c.error));
});

test("claimBooking: rebooking a cancelled row only wins if it is still cancelled; release restores it", async () => {
  const old = { id: "b1", status: "CANCELLED", interviewerId: "i0", startsAt: new Date("2026-12-19T10:00:00Z"), minutes: 30, eventId: "ev0", meetUrl: "m0", createdById: "hr0" };
  const won = fakeDb(old);
  const c = await claimBooking(won.db, key, data);
  assert.ok(!("error" in c) && c.id === "b1");
  assert.deepEqual((won.calls.find((x) => x.op === "updateMany")!.arg as { where: unknown }).where, { id: "b1", status: "CANCELLED" });
  await releaseClaim(won.db, c as never);
  const back = won.calls.at(-1) as { op: string; arg: { where: unknown; data: Record<string, unknown> } };
  assert.deepEqual([back.op, back.arg.where], ["update", { id: "b1" }]);
  for (const [k, v] of Object.entries(old)) if (k !== "id") assert.deepEqual(back.arg.data[k], v, k);

  const lost = fakeDb(old, { updated: 0 });
  const c2 = await claimBooking(lost.db, key, data);
  assert.ok("error" in c2 && /already has an interview/.test(c2.error));
});

test("claimBooking: a live booking is refused without writing", async () => {
  const { db, calls } = fakeDb({ id: "b1", status: "BOOKED" });
  const c = await claimBooking(db, key, data);
  assert.ok("error" in c);
  assert.deepEqual(calls.map((x) => x.op), ["findUnique"]);
});
