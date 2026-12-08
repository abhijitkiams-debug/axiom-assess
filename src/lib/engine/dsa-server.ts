import "server-only";
import { prisma } from "../db";
import { DSA_SECTION, DSA_VARIANTS, paperSections, sequenceCreator } from "./dsa";
import type { AttemptItem } from "./select";

// `db push` does not manage sequences; create it on first use.
const ensureSequence = sequenceCreator(() => prisma.$executeRawUnsafe(`CREATE SEQUENCE IF NOT EXISTS dsa_variant_seq`));

/**
 * The candidate's variant, set once and never changed (BR-1, BR-2).
 * An existing row always wins; `pick` (HR's choice) only applies when there is none.
 * A per-candidate advisory lock serialises concurrent calls, so a race neither creates two rows
 * nor burns a sequence number (which would skew the even spread). ON CONFLICT stays as a backstop.
 * One batch transaction, not an interactive one: no 5 s Prisma timer to run out in a start burst (concurrent-load FR-5).
 */
export async function ensureVariant(userId: string, pick?: { variant: number; setById: string }): Promise<number> {
  const have = await prisma.candidateVariant.findUnique({ where: { userId }, select: { variant: true } });
  if (have) return have.variant;
  await ensureSequence();
  const picked = pick && (DSA_VARIANTS as readonly number[]).includes(pick.variant) ? pick.variant : null;
  await prisma.$transaction([
    prisma.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`dsa-variant:${userId}`}))`,
    // COALESCE is lazy, so nextval runs only without a pick; NOT EXISTS stops it after a lost race.
    // The round robin mirrors variantFromSeq.
    prisma.$executeRaw`
      INSERT INTO "CandidateVariant" (id, "userId", variant, source, "setById", "createdAt")
      SELECT ${`cv_${userId}`}, ${userId}, COALESCE(${picked}::int, ((nextval('dsa_variant_seq') - 1) % ${DSA_VARIANTS.length}) + 1),
             ${pick ? "HR" : "AUTO"}::"VariantSource", ${pick?.setById ?? null}, now()
      WHERE NOT EXISTS (SELECT 1 FROM "CandidateVariant" WHERE "userId" = ${userId})
      ON CONFLICT ("userId") DO NOTHING`,
  ]);
  return (await prisma.candidateVariant.findUniqueOrThrow({ where: { userId }, select: { variant: true } })).variant;
}

/** Builds the 25-question paper from the candidate's variant only: DSA then LLD, shuffled within (dsa-lld-25). */
export async function assembleDsaPaper(variant: number, dsaCount: number): Promise<AttemptItem[]> {
  const out: AttemptItem[] = [];
  for (const { key, n } of paperSections(dsaCount)) {
    const s = { key };
    const pool = await prisma.question.findMany({ where: { dsaVariant: variant, dsaSection: s.key, active: true }, select: { id: true, options: true, answer: true } });
    if (pool.length < n) throw new Error("Question bank too small for DSA + LLD");
    const picked = pool.map((q) => ({ q, r: Math.random() })).sort((a, b) => a.r - b.r).slice(0, n).map((x) => x.q);
    for (const q of picked) out.push({ q: q.id, o: (q.options as { id: string }[]).map((o) => o.id), s: s.key, k: q.answer });
  }
  return out;
}

/** Paper sections of any variant short of the active questions the split needs (publish check, FR-005). */
export async function dsaShortfall(dsaCount: number) {
  const rows = await prisma.question.groupBy({ by: ["dsaVariant", "dsaSection"], where: { dsaVariant: { not: null }, active: true }, _count: true });
  const have = new Map(rows.map((r) => [`${r.dsaVariant}:${r.dsaSection}`, r._count]));
  return DSA_VARIANTS.flatMap((v) => paperSections(dsaCount).map((s) => ({ variant: v, section: DSA_SECTION[s.key].label, have: have.get(`${v}:${s.key}`) ?? 0, n: s.n }))).filter((x) => x.have < x.n);
}
