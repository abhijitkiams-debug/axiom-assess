// time-and-exit release 14: marks kept on a phone without signal (FR-C3). A shared phone never sends one person's mark as another's.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { drop, keep, kept, nextHere, send, type Kept } from "../../src/lib/attendance/queue";

const store = new Map<string, string>();
let full = false;
beforeEach(() => {
  store.clear(); full = false;
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, x: string) => { if (full) throw new Error("full"); store.set(k, x); }, removeItem: (k: string) => store.delete(k) };
});
const item = (key: string, who = "dev", way: "IN" | "OUT" = "IN", at = "2027-06-02T03:30:00.000Z"): Kept => ({ key, who, way, at, place: null });
const answer = (body: unknown, status = 200) => { const seen: { marks: { key: string; waitedSince: string | null }[] }[] = []; globalThis.fetch = (async (_u: string, o: { body: string }) => { seen.push(JSON.parse(o.body)); return new Response(JSON.stringify(body), { status }); }) as unknown as typeof fetch; return seen; };

test("what was pressed is sent once and then forgotten; a retry says when it was pressed", async () => {
  keep(item("a")); keep(item("b", "dev", "OUT", "2027-06-02T12:30:00.000Z"));
  const seen = answer({ results: [{ key: "a", ok: true }, { key: "b", ok: true }] });
  assert.deepEqual(await send("dev", "b"), { state: "sent", refused: null });
  assert.deepEqual(seen[0].marks.map((m) => [m.key, m.waitedSince]), [["a", "2027-06-02T03:30:00.000Z"], ["b", null]]);
  assert.deepEqual(kept("dev"), []);
});

test("another person's marks stay on the phone and are never sent", async () => {
  keep(item("a", "bala"));
  const seen = answer({ results: [] });
  assert.equal((await send("dev")).state, "sent");
  assert.equal(seen.length, 0);
  assert.equal(kept("bala").length, 1);
});

test("without signal, or signed out, they wait", async () => {
  keep(item("a"));
  globalThis.fetch = (async () => { throw new TypeError("offline"); }) as typeof fetch;
  assert.equal((await send("dev")).state, "waiting");
  answer({}, 401);
  assert.equal((await send("dev")).state, "signin");
  answer({}, 502);
  assert.equal((await send("dev")).state, "waiting");
  assert.equal(kept("dev").length, 1);
});

test("one that is refused is said, and not sent again until the person lets it go", async () => {
  keep({ ...item("a"), place: { lat: 1, lng: 1, accuracy: 5 } }); keep(item("b"));
  answer({ results: [{ key: "a", ok: false, error: "Too old." }, { key: "b", ok: false, error: "You already marked In." }] });
  assert.deepEqual(await send("dev", "b"), { state: "sent", refused: "You already marked In." });
  assert.deepEqual(kept("dev").map((k) => [k.key, k.refused]), [["a", "Too old."]], "the one just pressed was answered on the spot");
  assert.equal(kept("dev")[0].place, null, "where they were doesn't stay on the phone for a mark that won't be sent");
  const seen = answer({ results: [] });
  await send("dev");
  assert.equal(seen.length, 0);
  drop(["a"]);
  assert.deepEqual(kept("dev"), []);
});

test("a full phone says so, and what is kept there may be nonsense", () => {
  full = true;
  assert.equal(keep(item("a")), false);
  full = false;
  store.set("attendance:queue", "{oops");
  assert.deepEqual(kept("dev"), []);
  store.set("attendance:queue", JSON.stringify([1, null, { key: "x" }, item("a")]));
  assert.deepEqual(kept("dev").map((k) => k.key), ["a"]);
});

test("the button turns after a mark that waits", () => {
  const now = Date.parse("2027-06-02T12:00:00Z");
  assert.equal(nextHere("IN", [], now), "IN");
  assert.equal(nextHere("IN", [item("a")], now), "OUT");
  assert.equal(nextHere("OUT", [item("a", "dev", "OUT")], now), "IN");
  assert.equal(nextHere("IN", [item("a")], now + 86_400_000), "IN", "a new day starts with In");
});
