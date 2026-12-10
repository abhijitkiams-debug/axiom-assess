-- Prisma warns "data loss" when db push adds a UNIQUE index to an existing table, even for a brand-new
-- all-NULL column. Pre-create the column and index (same names Prisma uses) so db push finds nothing to warn about.
DO $$
BEGIN
  IF to_regclass('"User"') IS NOT NULL THEN
    ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "loginId" TEXT;
    CREATE UNIQUE INDEX IF NOT EXISTS "User_loginId_key" ON "User"("loginId");
  END IF;
END $$;

-- retest: one attempt per (test, student, round). Pre-create the columns and swap the unique index (Prisma's names)
-- so db push doesn't stop on the new unique key. Existing rows become round 1, so the new key holds.
DO $$
BEGIN
  IF to_regclass('"Attempt"') IS NOT NULL THEN
    ALTER TABLE "Attempt" ADD COLUMN IF NOT EXISTS "round" INTEGER NOT NULL DEFAULT 1;
    ALTER TABLE "Attempt" ADD COLUMN IF NOT EXISTS "replacedAt" TIMESTAMP(3);
    CREATE UNIQUE INDEX IF NOT EXISTS "Attempt_assessmentId_candidateId_round_key" ON "Attempt"("assessmentId", "candidateId", "round");
    DROP INDEX IF EXISTS "Attempt_assessmentId_candidateId_key";
  END IF;
END $$;
