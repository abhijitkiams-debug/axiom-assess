// Runs once when the Node server starts (Next instrumentation hook).
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { runDailyPurge } = await import("./lib/retention-server");
  const tick = () => runDailyPurge().catch((e) => console.error("[retention] daily purge failed", e));
  setTimeout(tick, 60_000);
  setInterval(tick, 3_600_000);
}
