import "server-only";
import { prisma } from "../db";
import { DSA_SECTIONS, DSA_VARIANTS, sequenceCreator, variantFromSeq } from "./dsa";
import type { AttemptItem } from "./select";

// `db push` does not manage sequences; create it on first use.
const ensureSequence = sequenceCreator(() => prisma.$executeRawUnsafe(`CREATE SEQUENCE IF NOT EXISTS dsa_variant_seq`));

/**
 * The candidate's variant, set once and never changed (BR-1, BR-2).
 * An existing row always wins; `pick` (HR's choice) only applies when there is none.
 * A per-candidate advisory lock serialises concurrent calls, so a race neither creates two rows
 * nor burns a sequence number (which would skew the even spread). ON CONFLICT stays as a backstop.
 */
export async function ensureVariant(userId: string, pick?: { variant: number; setById: string }): Promise<number> {
  const have = await prisma.candidateVariant.findUnique({ where: { userId }, select: { variant: true } });
  if (have) return have.variant;
  await ensureSequence();
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`dsa-variant:${userId}`}))`;
    const won = await tx.candidateVariant.findUnique({ where: { userId }, select: { variant: true } });
    if (won) return won.variant;
    let variant: number;
    if (pick && (DSA_VARIANTS as readonly number[]).includes(pick.variant)) variant = pick.variant;
    else {
      const [r] = await tx.$queryRaw<{ n: bigint }[]>`SELECT nextval('dsa_variant_seq') AS n`;
      variant = variantFromSeq(Number(r.n));
    }
    await tx.$executeRaw`
      INSERT INTO "CandidateVariant" (id, "userId", variant, source, "setById", "createdAt")
      VALUES (${`cv_${userId}`}, ${userId}, ${variant}, ${pick ? "HR" : "AUTO"}::"VariantSource", ${pick?.setById ?? null}, now())
      ON CONFLICT ("userId") DO NOTHING`;
    return (await tx.candidateVariant.findUniqueOrThrow({ where: { userId }, select: { variant: true } })).variant;
  });
}

/** Builds the paper from the candidate's variant only: N per section, sections in order, shuffled within. */
export async function assembleDsaPaper(variant: number, perSection: number): Promise<AttemptItem[]> {
  const out: AttemptItem[] = [];
  for (const s of DSA_SECTIONS) {
    const pool = await prisma.question.findMany({ where: { dsaVariant: variant, dsaSection: s.key, active: true }, select: { id: true, options: true, answer: true } });
    if (pool.length < perSection) throw new Error("Question bank too small for DSA + LLD");
    const picked = pool.map((q) => ({ q, r: Math.random() })).sort((a, b) => a.r - b.r).slice(0, perSection).map((x) => x.q);
    for (const q of picked) out.push({ q: q.id, o: (q.options as { id: string }[]).map((o) => o.id), s: s.key, k: q.answer });
  }
  return out;
}

/** Sections of any variant that are short of `perSection` active questions (publish check, BR-5). */
export async function dsaShortfall(perSection: number) {
  const rows = await prisma.question.groupBy({ by: ["dsaVariant", "dsaSection"], where: { dsaVariant: { not: null }, active: true }, _count: true });
  const have = new Map(rows.map((r) => [`${r.dsaVariant}:${r.dsaSection}`, r._count]));
  return DSA_VARIANTS.flatMap((v) => DSA_SECTIONS.map((s) => ({ variant: v, section: s.label, have: have.get(`${v}:${s.key}`) ?? 0 }))).filter((x) => x.have < perSection);
}
