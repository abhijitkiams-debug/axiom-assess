/** Idempotent backfill at startup: give every candidate of our company a loginId (DESIGN §2). */
import { closeIdle, prisma, runAs } from "../src/lib/db";
import { OUR_COMPANY } from "../src/lib/session";
import { backfillLoginId } from "../src/lib/students";

/** Earlier runs stored fallback IDs with a lower-case tail; sign-in upper-cases input, so those could never match. */
async function repairCase(taken: Set<string>) {
  const bad = await prisma.$queryRaw<{ id: string; loginId: string }[]>`SELECT "id", "loginId" FROM "User" WHERE "loginId" <> upper("loginId") ORDER BY "createdAt" ASC`;
  let fixed = 0;
  for (const u of bad) {
    const up = u.loginId.toUpperCase();
    if (taken.has(up)) { console.log(`[backfill] case repair skipped (upper-case ID already in use) ${u.id}`); continue; }
    await prisma.user.update({ where: { id: u.id }, data: { loginId: up } });
    taken.delete(u.loginId);
    taken.add(up);
    fixed++;
  }
  if (bad.length) console.log(`[backfill] login IDs upper-cased: ${fixed} of ${bad.length}`);
}

async function main() {
  const taken = new Set((await prisma.user.findMany({ where: { loginId: { not: null } }, select: { loginId: true } })).map((u) => u.loginId!));
  await repairCase(taken);
  const todo = await prisma.user.findMany({
    where: { role: "CANDIDATE", loginId: null },
    select: { id: true, rollNumber: true, college: { select: { code: true } } },
    orderBy: { createdAt: "asc" },
  });
  let fallbacks = 0;
  let suffixed = 0;
  for (const u of todo) {
    const { id: base, fallback } = backfillLoginId(u.college?.code, u.rollNumber, u.id);
    let id = base;
    for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
    taken.add(id);
    await prisma.user.update({ where: { id: u.id }, data: { loginId: id } });
    if (fallback) { fallbacks++; console.log(`[backfill] fallback ${u.id} -> ${id}`); }
    if (id !== base) { suffixed++; console.log(`[backfill] suffixed ${u.id} -> ${id}`); }
  }
  console.log(`[backfill] candidates updated: ${todo.length} (fallback ${fallbacks}, suffixed ${suffixed})`);
}

runAs(OUR_COMPANY, main).catch((e) => { console.error(e); process.exit(1); }).finally(() => closeIdle(Date.now(), true));
