-- Release 34: people with experience, and those with no job yet (specs/features/experienced-candidates, DESIGN section 1). Two new tables, locked like the rest
-- (3_lock), and five facts on "Application", all empty. No row of today changes (scripts/numbers.sql sees no change). Runs after 9q_roles.
-- Way back: redeploy the release before, which doesn't know any of it. undo.sql takes it away.

-- Adding the columns briefly stops writes to this table. Waiting for that is limited to 5 seconds; after it nothing waits.
SET LOCAL statement_timeout = '5s';
LOCK TABLE "Application" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

ALTER TABLE "Application"
    ADD COLUMN "years" DECIMAL(3,1), -- of experience
    ADD COLUMN "company" TEXT,
    ADD COLUMN "jobTitle" TEXT, -- not "title": queries of today say that alone for the job's, and would stop, also in the release before
    ADD COLUMN "city" TEXT,
    ADD COLUMN "noticeDays" INTEGER,
    ADD CONSTRAINT "Application_years_check" CHECK ("years" BETWEEN 0 AND 60),
    ADD CONSTRAINT "Application_noticeDays_check" CHECK ("noticeDays" BETWEEN 0 AND 365);

-- Somebody HR added who is in no job yet. Put into one, they become an "Application" and leave here (src/lib/candidates/prospects.ts).
CREATE TABLE "Prospect" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "link" TEXT,
    "note" TEXT,
    "years" DECIMAL(3,1),
    "company" TEXT,
    "jobTitle" TEXT,
    "city" TEXT,
    "noticeDays" INTEGER,
    "source" TEXT NOT NULL,
    "consentText" TEXT NOT NULL, -- the words they agreed to
    "consentAt" TIMESTAMP(3) NOT NULL,
    "deleteOn" DATE NOT NULL, -- 12 months after that
    "addedById" TEXT NOT NULL,
    "formKey" TEXT, -- one per opened form, so pressing Save twice is one person
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "Prospect_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Prospect_contact_check" CHECK ("email" IS NOT NULL OR "phone" IS NOT NULL),
    CONSTRAINT "Prospect_years_check" CHECK ("years" BETWEEN 0 AND 60),
    CONSTRAINT "Prospect_noticeDays_check" CHECK ("noticeDays" BETWEEN 0 AND 365)
);
CREATE UNIQUE INDEX "Prospect_companyId_formKey_key" ON "Prospect"("companyId", "formKey");
CREATE INDEX "Prospect_deleteOn_idx" ON "Prospect"("deleteOn");

-- Their resume, sealed (ADR-008).
CREATE TABLE "ProspectFile" (
    "prospectId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL, -- pdf | docx
    "size" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "ProspectFile_pkey" PRIMARY KEY ("prospectId"),
    CONSTRAINT "ProspectFile_prospectId_fkey" FOREIGN KEY ("prospectId") REFERENCES "Prospect"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- The lock and the link checks, exactly as 3_lock gives every other table.
ALTER TABLE "Prospect" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ProspectFile" ENABLE ROW LEVEL SECURITY;
CREATE POLICY company ON "Prospect" USING ("companyId" = app_company()) WITH CHECK ("companyId" = app_company());
CREATE POLICY company ON "ProspectFile" USING ("companyId" = app_company()) WITH CHECK ("companyId" = app_company());
GRANT SELECT, INSERT, UPDATE, DELETE ON "Prospect", "ProspectFile" TO axiom_app;
CREATE TRIGGER "company_link_prospectId" BEFORE INSERT OR UPDATE OF "prospectId" ON "ProspectFile" FOR EACH ROW EXECUTE FUNCTION app_check_link('prospectId', 'Prospect', 'id');

-- Recorded in the same transaction as the change, so "unfinished" always means "nothing was applied" (scripts/migrate.mjs).
DO $$ BEGIN
  IF to_regclass('"_prisma_migrations"') IS NOT NULL THEN
    UPDATE "_prisma_migrations" SET "finished_at" = now(), "applied_steps_count" = 1
    WHERE "migration_name" = '9r_prospects' AND "finished_at" IS NULL AND "rolled_back_at" IS NULL;
  END IF;
END $$;
