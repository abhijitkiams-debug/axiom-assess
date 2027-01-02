import { Prisma } from "@prisma/client";
import { purgeAgent } from "./agent/reminders";
import { purgePlaces } from "./attendance/marks";
import { activeCompanies, everyCompany } from "./company";
import { prisma, runAs } from "./db";
import { purgeQuestions } from "./desks/questions";
import { startProbations } from "./exit/probation";
import { purgeLeaveFiles, runLeave } from "./leave/entries";
import { recount } from "./leave/requests";
import { purgeOffers } from "./offers/offers";
import { purgeOpenings, purgePapers } from "./openings/cleanup";
import { companyToday } from "./people/access";
import { purgeProspects } from "./candidates/prospects";
import { purgeImports } from "./people/import";
import { purgePhotos } from "./people/photo";
import { purgeStaffPapers } from "./people/profile-cleanup";
import { purgeCutoff } from "./retention";
import { dbStore } from "./settings";

type Retention = { days: number | null; lastRun?: string };
const KEY = "retention";

export async function getRetention(): Promise<Retention> {
  const v = (await dbStore.get(KEY)) as Retention | null;
  return { days: typeof v?.days === "number" ? v.days : null, lastRun: v?.lastRun };
}
export async function setRetention(r: Retention) {
  await dbStore.set(KEY, r);
}

/** Attempts whose proctoring data is due: ended (not in progress) before the cutoff and not purged yet. */
const due = (cutoff: Date): Prisma.AttemptWhereInput => ({
  status: { not: "IN_PROGRESS" },
  proctorPurgedAt: null,
  OR: [{ submittedAt: { lt: cutoff } }, { submittedAt: null, deadlineAt: { lt: cutoff } }],
});

export async function previewPurge(days: number, now = new Date()) {
  const cutoff = purgeCutoff(days, now);
  const cond = Prisma.sql`a."status" <> 'IN_PROGRESS' AND a."proctorPurgedAt" IS NULL AND COALESCE(a."submittedAt", a."deadlineAt") < ${cutoff}`;
  const [r] = await prisma.$queryRaw<{ tests: bigint; flags: bigint; unreviewed: bigint; bytes: bigint }[]>(Prisma.sql`
    SELECT
      (SELECT COUNT(*) FROM "Attempt" a WHERE ${cond}) AS tests,
      (SELECT COUNT(*) FROM "ProctorEvent" e JOIN "Attempt" a ON a.id = e."attemptId" WHERE ${cond}) AS flags,
      (SELECT COUNT(*) FROM "ProctorEvent" e JOIN "Attempt" a ON a.id = e."attemptId" WHERE ${cond} AND e."reviewStatus" = 'PENDING' AND e."severity" <> 'INFO') AS unreviewed,
      (SELECT COALESCE(SUM(LENGTH(a."identityPhoto")), 0) FROM "Attempt" a WHERE ${cond})
        + (SELECT COALESCE(SUM(LENGTH(e."snapshot")), 0) FROM "ProctorEvent" e JOIN "Attempt" a ON a.id = e."attemptId" WHERE ${cond}) AS bytes`);
  return { tests: Number(r.tests), flags: Number(r.flags), unreviewed: Number(r.unreviewed), bytes: Number(r.bytes) };
}

/** Deletes flags (with snapshots) and ID photos of due attempts, 200 attempts per transaction. Safe to run twice. */
export async function purgeProctoring(days: number, now = new Date()) {
  const where = due(purgeCutoff(days, now));
  let tests = 0, flags = 0;
  for (;;) {
    const ids = (await prisma.attempt.findMany({ where, select: { id: true }, take: 200 })).map((a) => a.id);
    if (!ids.length) break;
    const [events] = await prisma.$transaction([
      prisma.proctorEvent.deleteMany({ where: { attemptId: { in: ids } } }),
      prisma.attempt.updateMany({ where: { id: { in: ids } }, data: { identityPhoto: null, proctorPurgedAt: now } }),
    ]);
    tests += ids.length;
    flags += events.count;
  }
  return { tests, flags };
}

export async function logPurge(actorId: string | null, days: number, r: { tests: number; flags: number }) {
  await prisma.auditLog.create({ data: { actorId, action: "purge", entity: "proctoring", meta: { days, ...r } } }).catch(() => {});
}

/** Called hourly by src/instrumentation.ts; does the work at most once a day. */
export async function runDailyPurge(now = new Date()) {
  const r = await getRetention();
  if (!r.days || (r.lastRun && now.getTime() - Date.parse(r.lastRun) < 23 * 3_600_000)) return;
  await setRetention({ ...r, lastRun: now.toISOString() });
  const done = await purgeProctoring(r.days, now);
  if (done.tests) await logPurge(null, r.days, done);
}

/** The daily purge, one company after another by its own setting. One company's failure does not stop the rest. */
export async function purgeEveryCompany() {
  for (const id of await activeCompanies()) {
    await runAs(id, () => runDailyPurge()).catch((e) => console.error(`[retention] daily purge failed for ${id}`, e));
    await runAs(id, async () => startProbations(await companyToday())).catch((e) => console.error(`[probation] new probations were not started for ${id}`, e));
    // Leave that is due is given, and leave ahead is counted again. Both do nothing the second time.
    await runAs(id, async () => { const today = await companyToday(); await runLeave(today); await recount(today); }).catch((e) => console.error(`[leave] what is due was not given for ${id}`, e));
  }
  // Uploaded files and old offer letters go on their day whatever a company's status.
  for (const id of await everyCompany()) {
    await runAs(id, () => purgeImports()).catch((e) => console.error(`[retention] unfinished imports were not cleared for ${id}`, e));
    await runAs(id, async () => purgeOffers(await companyToday())).catch((e) => console.error(`[retention] old offers were not cleared for ${id}`, e));
    await runAs(id, async () => purgeLeaveFiles(await companyToday())).catch((e) => console.error(`[retention] old leave documents were not cleared for ${id}`, e));
    await runAs(id, async () => purgeQuestions(await companyToday())).catch((e) => console.error(`[retention] old questions for a desk were not cleared for ${id}`, e));
    await runAs(id, async () => purgePhotos(await companyToday())).catch((e) => console.error(`[retention] photos of people who left were not cleared for ${id}`, e));
    await runAs(id, () => purgePlaces()).catch((e) => console.error(`[retention] old places of attendance were not cleared for ${id}`, e));
    await runAs(id, async () => purgeAgent(await companyToday())).catch((e) => console.error(`[retention] what the agent kept was not cleared for ${id}`, e));
    await runAs(id, async () => purgePapers(await companyToday())).catch((e) => console.error(`[retention] papers were not cleared for ${id}`, e)); // before the applications, which would take them along unsaid
    await runAs(id, async () => purgeStaffPapers(await companyToday())).catch((e) => console.error(`[retention] papers of people who left were not cleared for ${id}`, e));
    await runAs(id, async () => purgeProspects(await companyToday())).catch((e) => console.error(`[retention] people with no job yet were not cleared for ${id}`, e));
    await runAs(id, async () => purgeOpenings(await companyToday())).catch((e) => console.error(`[retention] old applications were not cleared for ${id}`, e));
  }
}
