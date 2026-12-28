-- Release 11: referrals (specs/features/openings, DESIGN section 2, Part B). One new table, locked like the rest (3_lock), and who referred
-- an applicant. Nothing existing changes, so release 10 keeps working on it. Runs after 9_openings. Way back: undo.sql.

-- Adding the column and its link briefly stops these tables. Waiting for that is limited to 5 seconds; after it nothing waits.
SET LOCAL statement_timeout = '5s';
LOCK TABLE "Employee", "Opening" IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE "Application" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

-- An employee's own link to a job. The code is what the link carries; it says nothing by itself.
CREATE TABLE "Referral" (
    "id" TEXT NOT NULL,
    "openingId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "Referral_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Referral_openingId_fkey" FOREIGN KEY ("openingId") REFERENCES "Opening"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Referral_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "Referral_openingId_employeeId_key" ON "Referral"("openingId", "employeeId");
CREATE UNIQUE INDEX "Referral_code_key" ON "Referral"("code");
CREATE INDEX "Referral_employeeId_idx" ON "Referral"("employeeId");

ALTER TABLE "Application"
  ADD COLUMN "referredById" TEXT,
  ADD CONSTRAINT "Application_referredById_fkey" FOREIGN KEY ("referredById") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Application_referredById_idx" ON "Application"("referredById");

-- The lock and the link checks, exactly as 3_lock gives every other table.
ALTER TABLE "Referral" ENABLE ROW LEVEL SECURITY;
CREATE POLICY company ON "Referral" USING ("companyId" = app_company()) WITH CHECK ("companyId" = app_company());
GRANT SELECT, INSERT, UPDATE, DELETE ON "Referral" TO axiom_app;
CREATE TRIGGER "company_link_openingId" BEFORE INSERT OR UPDATE OF "openingId" ON "Referral" FOR EACH ROW EXECUTE FUNCTION app_check_link('openingId', 'Opening', 'id');
CREATE TRIGGER "company_link_employeeId" BEFORE INSERT OR UPDATE OF "employeeId" ON "Referral" FOR EACH ROW EXECUTE FUNCTION app_check_link('employeeId', 'Employee', 'id');
CREATE TRIGGER "company_link_referredById" BEFORE INSERT OR UPDATE OF "referredById" ON "Application" FOR EACH ROW EXECUTE FUNCTION app_check_link('referredById', 'Employee', 'id');

-- Recorded in the same transaction as the change, so "unfinished" always means "nothing was applied" (scripts/migrate.mjs).
DO $$ BEGIN
  IF to_regclass('"_prisma_migrations"') IS NOT NULL THEN
    UPDATE "_prisma_migrations" SET "finished_at" = now(), "applied_steps_count" = 1
    WHERE "migration_name" = '9a_referrals' AND "finished_at" IS NULL AND "rolled_back_at" IS NULL;
  END IF;
END $$;
