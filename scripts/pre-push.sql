-- Prisma warns "data loss" when db push adds a UNIQUE index to an existing table, even for a brand-new
-- all-NULL column. Pre-create the column and index (same names Prisma uses) so db push finds nothing to warn about.
DO $$
BEGIN
  IF to_regclass('"User"') IS NOT NULL THEN
    ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "loginId" TEXT;
    CREATE UNIQUE INDEX IF NOT EXISTS "User_loginId_key" ON "User"("loginId");
  END IF;
END $$;
