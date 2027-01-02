-- Release 33: roles a company makes, and whose records their people reach (specs/features/roles-and-users, DESIGN section 4). Three new tables, locked like
-- the rest (3_lock), and one more kind of account. No row of today changes (scripts/numbers.sql sees no change). Runs after 9p_story.
-- Way back: before-going-back.sql, then redeploy the release before, which doesn't know the kind. undo.sql takes the tables away.

-- The links briefly stop writes to these tables. Waiting for that is limited to 5 seconds; after it nothing waits.
SET LOCAL statement_timeout = '5s';
LOCK TABLE "User", "Opening" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

-- Nothing below may name it: a value is only known once its transaction is over.
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'STAFF';

-- A module that isn't in "levels" is shut. The modules themselves are in src/lib/modules.ts.
CREATE TABLE "StaffRole" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "levels" JSONB NOT NULL DEFAULT '{}', -- { "CAMPUS": "SEE" or "MANAGE" }
    "ticks" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "StaffRole_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "StaffRole_levels_check" CHECK (jsonb_typeof("levels") = 'object' AND NOT jsonb_path_exists("levels", 'strict $.* ? (!(@ == "SEE" || @ == "MANAGE"))')
      AND NOT jsonb_path_exists("levels", 'strict $.* ? (@.type() != "string")')),
    CONSTRAINT "StaffRole_ticks_check" CHECK ("ticks" <@ ARRAY['SALARY', 'PAPERS', 'DOWNLOADS'])
);
CREATE UNIQUE INDEX "StaffRole_name_key" ON "StaffRole"("companyId", lower("name"));

-- One for each account of the kind STAFF. Without it such an account opens nothing. Whose employee records they reach is "EmployeeAccess", as for HR.
CREATE TABLE "StaffAccess" (
    "userId" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "allOrganisations" BOOLEAN NOT NULL DEFAULT false,
    "organisationIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "allOpenings" BOOLEAN NOT NULL DEFAULT false, -- false: those given to them ("OpeningPerson")
    "allMandates" BOOLEAN NOT NULL DEFAULT false, -- false: those given to them ("Mandate"."assigneeId")
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "StaffAccess_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "StaffAccess_organisations_check" CHECK (NOT "allOrganisations" OR cardinality("organisationIds") = 0),
    CONSTRAINT "StaffAccess_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "StaffAccess_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "StaffRole"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "StaffAccess_roleId_idx" ON "StaffAccess"("roleId");

-- Who an opening is given to.
CREATE TABLE "OpeningPerson" (
    "openingId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "OpeningPerson_pkey" PRIMARY KEY ("openingId", "userId"),
    CONSTRAINT "OpeningPerson_openingId_fkey" FOREIGN KEY ("openingId") REFERENCES "Opening"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "OpeningPerson_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "OpeningPerson_userId_idx" ON "OpeningPerson"("userId");

-- The lock and the link checks, exactly as 3_lock gives every other table.
ALTER TABLE "StaffRole" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "StaffAccess" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "OpeningPerson" ENABLE ROW LEVEL SECURITY;
CREATE POLICY company ON "StaffRole" USING ("companyId" = app_company()) WITH CHECK ("companyId" = app_company());
CREATE POLICY company ON "StaffAccess" USING ("companyId" = app_company()) WITH CHECK ("companyId" = app_company());
CREATE POLICY company ON "OpeningPerson" USING ("companyId" = app_company()) WITH CHECK ("companyId" = app_company());
GRANT SELECT, INSERT, UPDATE, DELETE ON "StaffRole", "StaffAccess", "OpeningPerson" TO axiom_app;
CREATE TRIGGER "company_link_userId" BEFORE INSERT OR UPDATE OF "userId" ON "StaffAccess" FOR EACH ROW EXECUTE FUNCTION app_check_link('userId', 'User', 'id');
CREATE TRIGGER "company_link_roleId" BEFORE INSERT OR UPDATE OF "roleId" ON "StaffAccess" FOR EACH ROW EXECUTE FUNCTION app_check_link('roleId', 'StaffRole', 'id');
CREATE TRIGGER "company_link_openingId" BEFORE INSERT OR UPDATE OF "openingId" ON "OpeningPerson" FOR EACH ROW EXECUTE FUNCTION app_check_link('openingId', 'Opening', 'id');
CREATE TRIGGER "company_link_userId" BEFORE INSERT OR UPDATE OF "userId" ON "OpeningPerson" FOR EACH ROW EXECUTE FUNCTION app_check_link('userId', 'User', 'id');

-- Recorded in the same transaction as the change, so "unfinished" always means "nothing was applied" (scripts/migrate.mjs).
DO $$ BEGIN
  IF to_regclass('"_prisma_migrations"') IS NOT NULL THEN
    UPDATE "_prisma_migrations" SET "finished_at" = now(), "applied_steps_count" = 1
    WHERE "migration_name" = '9q_roles' AND "finished_at" IS NULL AND "rolled_back_at" IS NULL;
  END IF;
END $$;
