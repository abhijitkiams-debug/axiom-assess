// Runs once when the Node server starts (Next instrumentation hook).
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // With several server processes (scripts/serve.mjs) only worker 1 runs background work (concurrent-load FR-4).
  if (process.env.WORKER_INDEX && process.env.WORKER_INDEX !== "1") return;
  const { runDailyPurge } = await import("./lib/retention-server");
  const { sweepRateLimits } = await import("./lib/ratelimit");
  const tick = () => {
    runDailyPurge().catch((e) => console.error("[retention] daily purge failed", e));
    sweepRateLimits().catch((e) => console.error("[ratelimit] sweep failed", e));
  };
  setTimeout(tick, 60_000);
  setInterval(tick, 3_600_000);
}
