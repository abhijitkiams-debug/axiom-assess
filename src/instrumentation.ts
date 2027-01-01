// Runs once when the Node server starts (Next instrumentation hook).
export async function register() {
  // Written as "only when nodejs": Next also builds this file for the edge runtime and drops this block there.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // With several server processes (scripts/serve.mjs) only worker 1 runs background work (concurrent-load FR-4).
    if (process.env.WORKER_INDEX && process.env.WORKER_INDEX !== "1") return;
    const { purgeEveryCompany } = await import("./lib/retention-server");
    const { sweepRateLimits } = await import("./lib/ratelimit");
    const tick = () => {
      purgeEveryCompany().catch((e) => console.error("[retention] daily purge failed", e));
      sweepRateLimits().catch((e) => console.error("[ratelimit] sweep failed", e));
    };
    setTimeout(tick, 60_000);
    setInterval(tick, 3_600_000);
    // The hiring plan moves people on (hiring-plan FR-A3).
    const { everyCompanysPlans } = await import("./lib/plan/run");
    setInterval(() => void everyCompanysPlans().catch((e) => console.error("[plan] the companies were not read", e instanceof Error ? e.name : "unknown")), 30_000);
    // The agent writes the day's messages at 9:00 where each company is, or as soon after as the server is up (agent-chases FR-A5).
    const { everyCompanysAgent } = await import("./lib/agent/run");
    setInterval(() => void everyCompanysAgent().catch((e) => console.error("[agent] the companies were not read", e instanceof Error ? e.name : "unknown")), 60_000);
  }
}
