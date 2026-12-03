import test from "node:test";
import assert from "node:assert/strict";
import { toClientPaper } from "../../src/lib/engine/select";

function keys(v: unknown, out: string[] = []): string[] {
  if (Array.isArray(v)) v.forEach((x) => keys(x, out));
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) { out.push(k); keys(x, out); }
  return out;
}

test("clientPaper output has no k or answer key at any depth", () => {
  const items = [
    { q: "q1", o: ["b", "a"] },
    { q: "q2", o: ["a", "b"], s: "subj1", k: "a" },
  ];
  const qs = ["q1", "q2"].map((id) => ({
    id, stem: "s", figure: null, category: id === "q1" ? "LOGICAL" : null,
    options: [{ id: "a", text: "x" }, { id: "b", text: "y" }],
    answer: "a", explanation: "because", difficulty: 3,
  }));
  const paper = toClientPaper(items, qs as never);
  assert.equal(paper.length, 2);
  const all = keys(paper);
  for (const bad of ["k", "answer", "explanation", "s"]) assert.ok(!all.includes(bad), `leaked ${bad}`);
  assert.equal(JSON.stringify(paper).includes("subj1"), false);
});
