// Runs the app as several Node processes sharing one port (concurrent-load FR-2).
// WEB_CONCURRENCY sets how many (default: CPU count, at most 4). Each worker gets WORKER_INDEX 1..N;
// only worker 1 runs background timers (src/instrumentation.ts). A dead worker is replaced, at most every 5 s.
import "./check-lock.mjs"; // stops here unless the database keeps companies apart
import cluster from "node:cluster";
import os from "node:os";
import { createRequire } from "node:module";

const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
const port = process.env.PORT || "3100";
const n = Math.max(1, Math.floor(Number(process.env.WEB_CONCURRENCY)) || Math.min(os.availableParallelism(), 4));

cluster.setupPrimary({ exec: next, args: ["start", "-p", port] });
const indexOf = new Map(); // cluster worker id -> WORKER_INDEX
const startedAt = new Map(); // WORKER_INDEX -> last fork time
let stopping = false;

function fork(i) {
  startedAt.set(i, Date.now());
  indexOf.set(cluster.fork({ WORKER_INDEX: String(i) }).id, i);
}

cluster.on("exit", (w, code, signal) => {
  const i = indexOf.get(w.id);
  indexOf.delete(w.id);
  if (stopping) {
    if (indexOf.size === 0) process.exit(0);
    return;
  }
  const wait = Math.max(0, 5000 - (Date.now() - (startedAt.get(i) ?? 0)));
  console.error(`[serve] worker ${i} exited (${signal ?? code}); restarting in ${Math.round(wait / 1000)} s`);
  setTimeout(() => fork(i), wait);
});

for (const sig of ["SIGTERM", "SIGINT"]) {
  process.on(sig, () => {
    stopping = true;
    for (const w of Object.values(cluster.workers ?? {})) w?.process.kill(sig);
    setTimeout(() => process.exit(0), 10_000).unref();
  });
}

console.log(`[serve] starting ${n} worker(s) on port ${port}`);
for (let i = 1; i <= n; i++) fork(i);
