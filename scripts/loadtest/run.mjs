// Load generator (specs/features/concurrent-load FR-6). One virtual user = one candidate:
// home -> start -> test room -> 18 answers (think time) + heartbeats every 20 s -> submit -> result.
// usage: BASE=http://localhost:3100 [RAMP_S=60] [THINK_MIN_MS=3000 THINK_MAX_MS=8000] node scripts/loadtest/run.mjs tokens.json [N] [summary.json]
// Exits 1 if a target in the spec is missed. Stops itself if over 30% of requests fail.
import { readFileSync, writeFileSync } from "node:fs";
const B = process.env.BASE ?? "http://localhost:3100"; // a live run needs the owner's go-ahead each time (BR-2)
const { assessmentId, tokens } = JSON.parse(readFileSync(process.argv[2], "utf8"));
const N = Math.min(Number(process.argv[3]) || tokens.length, tokens.length);
const RAMP = Number(process.env.RAMP_S ?? 60) * 1000, THINK = [Number(process.env.THINK_MIN_MS ?? 3000), Number(process.env.THINK_MAX_MS ?? 8000)];
const stats = {}; const errors = {}; let inflight = 0, peak = 0, aborted = false, done = 0, failedUsers = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rec = (k, ms, ok, why) => { (stats[k] ??= { ms: [], fail: 0 }).ms.push(ms); if (!ok) { stats[k].fail++; errors[`${k} ${why}`] = (errors[`${k} ${why}`] ?? 0) + 1; } };
async function req(k, cookie, path, body) {
  if (aborted) throw new Error("aborted");
  const t = performance.now(); inflight++; peak = Math.max(peak, inflight);
  try {
    const r = await fetch(B + path, { method: body === undefined ? "GET" : "POST", redirect: "manual", signal: AbortSignal.timeout(60_000),
      headers: { cookie, origin: B, "content-type": "application/json", "user-agent": "axiom-loadtest" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text(); const ok = r.status < 400;
    rec(k, performance.now() - t, ok, r.status); if (!ok) throw new Error(`${k} ${r.status} ${text.slice(0, 120)}`);
    return text;
  } catch (e) { if (!String(e.message).startsWith(k)) rec(k, performance.now() - t, false, e.name); throw e; } finally { inflight--; }
}
async function user(i) {
  await sleep((RAMP * i) / N);
  const cookie = `iqp_session=${tokens[i]}`;
  let beating = true;
  try {
    await req("GET /me", cookie, "/me");
    const s = JSON.parse(await req("POST start", cookie, "/api/attempts/start", { assessmentId, systemCheck: { loadtest: true } }));
    const html = await req("GET test room", cookie, `/me/attempt/${s.attemptId}`);
    const qids = [...new Set([...html.matchAll(/\\?"id\\?":\\?"(c[a-z0-9]{20,30})\\?"/g)].map((m) => m[1]))];
    if (qids.length !== 18) throw new Error(`paper parse: ${qids.length} ids`);
    const hb = (async () => { while (beating && !aborted) { await sleep(20_000); if (beating) await req("POST heartbeat", cookie, `/api/attempts/${s.attemptId}/heartbeat`, {}).catch(() => {}); } })();
    for (const q of qids) { await sleep(THINK[0] + Math.random() * (THINK[1] - THINK[0])); await req("POST answer", cookie, `/api/attempts/${s.attemptId}/answer`, { qid: q, optionId: "abcd"[Math.floor(Math.random() * 4)], ms: 4000 }); }
    beating = false;
    await req("POST submit", cookie, `/api/attempts/${s.attemptId}/submit`, {});
    await req("GET result", cookie, `/me/results/${s.attemptId}`);
  } catch (e) { failedUsers++; if (failedUsers <= 5) console.error(`user ${i}:`, e.message); } finally { beating = false; done++; }
}
const t0 = Date.now();
const tick = setInterval(() => {
  const all = Object.values(stats).reduce((a, s) => [a[0] + s.ms.length, a[1] + s.fail], [0, 0]);
  console.log(`t=${Math.round((Date.now() - t0) / 1000)}s done=${done}/${N} inflight=${inflight} reqs=${all[0]} fails=${all[1]}`);
  if (all[0] > 200 && all[1] / all[0] > 0.3) { aborted = true; console.log("ABORT: over 30% of requests failing"); }
}, 10_000);
await Promise.all(Array.from({ length: N }, (_, i) => user(i)));
clearInterval(tick);
const pct = (a, p) => a[Math.min(a.length - 1, Math.floor((p / 100) * a.length))];
const rows = Object.entries(stats).map(([k, s]) => { const a = s.ms.sort((x, y) => x - y); return { endpoint: k, count: a.length, fail: s.fail, p50: Math.round(pct(a, 50)), p95: Math.round(pct(a, 95)), p99: Math.round(pct(a, 99)), max: Math.round(a.at(-1)) }; });
const summary = { users: N, completed: N - failedUsers, failedUsers, aborted, peakInflight: peak, seconds: Math.round((Date.now() - t0) / 1000), rows, errors };
writeFileSync(process.argv[4] ?? "/dev/null", JSON.stringify(summary, null, 2));
console.table(rows); console.log("errors", errors); console.log(`users ok ${N - failedUsers}/${N}, peak in-flight ${peak}, ${summary.seconds}s`);
// Targets from the spec: nobody dropped, <0.5% failed requests, saves p95 < 1 s and p99 < 3 s, pages p95 < 3 s.
const SAVE = new Set(["POST answer", "POST heartbeat"]);
const fails = rows.reduce((a, r) => a + r.fail, 0), total = rows.reduce((a, r) => a + r.count, 0);
const checks = [
  [`0 candidates dropped (${failedUsers})`, failedUsers === 0],
  [`under 0.5% of requests fail (${((100 * fails) / total).toFixed(2)}%)`, fails / total < 0.005],
  ...rows.map((r) => SAVE.has(r.endpoint)
    ? [`${r.endpoint} p95 ${r.p95} ms < 1000, p99 ${r.p99} ms < 3000`, r.p95 < 1000 && r.p99 < 3000]
    : [`${r.endpoint} p95 ${r.p95} ms < 3000`, r.p95 < 3000]),
];
for (const [what, ok] of checks) console.log(ok ? "PASS" : "FAIL", what);
process.exit(checks.every((c) => c[1]) ? 0 : 1);
