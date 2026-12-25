// Load-test fixture (specs/features/concurrent-load FR-6). Runs inside the app container:
//   node_modules/.bin/tsx scripts/loadtest/setup.ts setup 1000 > tokens.json   (prints {assessmentId, tokens})
//   node_modules/.bin/tsx scripts/loadtest/setup.ts cleanup                     (deletes it all, restores question counters)
// Users are LT-0..N-1 in college LOADTEST with no usable password; their sessions are signed here with the app's own code.
import { PrismaClient } from "@prisma/client";
import { OUR_COMPANY, signSession } from "../../src/lib/session";
const prisma = new PrismaClient();
const CODE = "LOADTEST", TITLE = "Load test (delete me)";
async function cleanup() {
  const col = await prisma.college.findUnique({ where: { companyId_code: { companyId: OUR_COMPANY, code: CODE } } });
  const as = await prisma.assessment.findMany({ where: { title: TITLE }, select: { id: true } });
  const users = col ? await prisma.user.findMany({ where: { collegeId: col.id, loginId: { startsWith: "LT-" } }, select: { id: true } }) : [];
  const ids = users.map((u) => u.id), aids = as.map((a) => a.id);
  // Attempts and their children cascade from Assessment/User; delete explicitly where they don't.
  // Undo the question counters these attempts bumped (served at start, correct at finalize).
  const atts = await prisma.attempt.findMany({ where: { OR: [{ assessmentId: { in: aids } }, { candidateId: { in: ids } }] }, select: { items: true, answers: true, status: true } });
  const served = new Map<string, number>(), correct = new Map<string, number>();
  const qids = [...new Set(atts.flatMap((t) => (t.items as { q: string }[]).map((i) => i.q)))];
  const key = new Map((await prisma.question.findMany({ where: { id: { in: qids } }, select: { id: true, answer: true } })).map((q) => [q.id, q.answer]));
  for (const t of atts) for (const { q } of t.items as { q: string }[]) {
    served.set(q, (served.get(q) ?? 0) + 1);
    const ans = (t.answers as Record<string, { a?: string | null }>)[q]?.a;
    if (t.status !== "IN_PROGRESS" && ans && ans === key.get(q)) correct.set(q, (correct.get(q) ?? 0) + 1);
  }
  const r = await prisma.$transaction(async (tx) => {
    for (const [q, n] of served) await tx.$executeRaw`UPDATE "Question" SET "timesServed" = GREATEST(0, "timesServed" - ${n}), "timesCorrect" = GREATEST(0, "timesCorrect" - ${correct.get(q) ?? 0}) WHERE id = ${q}`;
    const at = await tx.attempt.deleteMany({ where: { OR: [{ assessmentId: { in: aids } }, { candidateId: { in: ids } }] } });
    const a = await tx.assessment.deleteMany({ where: { id: { in: aids } } });
    const u = await tx.user.deleteMany({ where: { id: { in: ids } } });
    const c = col ? await tx.college.deleteMany({ where: { id: col.id } }) : { count: 0 };
    return { questionsRestored: served.size, attempts: at.count, assessments: a.count, users: u.count, colleges: c.count };
  }, { timeout: 120_000 });
  console.error("cleanup", JSON.stringify(r));
}
async function setup(n: number) {
  const admin = await prisma.user.findFirst({ where: { role: "SUPER_ADMIN" }, orderBy: { createdAt: "asc" }, select: { id: true } });
  if (!admin) throw new Error("no super admin");
  const col = await prisma.college.create({ data: { name: TITLE, code: CODE } });
  const now = Date.now();
  const a = await prisma.assessment.create({ data: {
    title: TITLE, description: "Synthetic load test. Safe to delete.", createdById: admin.id, kind: "DSA_LLD", dsaCount: 20,
    durationMinutes: 60, questionCount: 25, categoryMix: {}, difficultyMix: {}, startsAt: new Date(now - 3600_000), endsAt: new Date(now + 6 * 3600_000),
    published: true, proctoring: { webcam: false, microphone: false, fullscreen: false, identityCheck: false, blockCopyPaste: false, snapshotIntervalSec: 45, maxViolations: 0, noiseSensitivity: 3 },
  } });
  await prisma.assessmentAssignment.create({ data: { assessmentId: a.id, collegeId: col.id } });
  await prisma.user.createMany({ data: Array.from({ length: n }, (_, i) => ({ loginId: `LT-${i}`, name: `Load User ${i}`, role: "CANDIDATE" as const, collegeId: col.id, passwordHash: "!no-login" })) });
  const users = await prisma.user.findMany({ where: { collegeId: col.id }, select: { id: true, name: true, loginId: true } });
  const tokens = await Promise.all(users.map((u) => signSession({ id: u.id, role: "CANDIDATE", name: u.name, email: null, loginId: u.loginId, collegeId: col.id, companyId: OUR_COMPANY })));
  process.stdout.write(JSON.stringify({ assessmentId: a.id, tokens }));
  console.error(`setup: college ${col.id}, assessment ${a.id}, ${users.length} users`);
}
const [cmd, n] = process.argv.slice(2);
(cmd === "cleanup" ? cleanup() : setup(Number(n) || 1000)).finally(() => prisma.$disconnect());
