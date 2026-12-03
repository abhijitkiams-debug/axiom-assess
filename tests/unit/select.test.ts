import test from "node:test";
import assert from "node:assert/strict";
import { pickFromPool, assemblePaper } from "../../src/lib/engine/select";

const opts = ["a", "b", "c", "d"].map((id) => ({ id }));
const q = (id: string, difficulty: number, answer = "b") => ({ id, difficulty, timesServed: 0, options: opts, answer });

test("pickFromPool borrows from adjacent levels and never repeats", () => {
  const pool = [q("q1", 1), q("q2", 2), q("q3", 2), q("q4", 5)];
  const got = pickFromPool(pool, { "1": 3 });
  assert.equal(got.length, 3);
  assert.equal(new Set(got.map((g) => g.id)).size, 3);
  assert.ok(!got.some((g) => g.id === "q4"), "level 5 is too far to borrow");
  assert.deepEqual([...got[0].options].sort(), ["a", "b", "c", "d"]);
});

test("pickFromPool returns fewer when the pool is short", () => {
  assert.equal(pickFromPool([q("q1", 1)], { "1": 3 }).length, 1);
});

test("subject-only paper: IQ count 0 gives only subject items with s and k", async () => {
  const pool = Array.from({ length: 12 }, (_, i) => q(`j${i}`, (i % 3) + 1, "c"));
  const tx = {
    question: {
      findMany: async (args: { where: Record<string, unknown> }) => {
        assert.ok(args.where.subjectId, "no IQ query when IQ count is 0");
        assert.equal(args.where.active, true);
        assert.deepEqual(args.where.subject, { active: true });
        return pool;
      },
    },
  };
  const items = await assemblePaper(0, {}, { "1": 40, "2": 30, "3": 30 }, { subj1: 10 }, tx as never);
  assert.equal(items.length, 10);
  for (const i of items) {
    assert.equal(i.s, "subj1");
    assert.equal(i.k, "c");
  }
});

test("subject shortfall makes assembly fail", async () => {
  const tx = { question: { findMany: async () => [q("j1", 1)] } };
  await assert.rejects(() => assemblePaper(0, {}, { "1": 100 }, { subj1: 3 }, tx as never), /too small/);
});
