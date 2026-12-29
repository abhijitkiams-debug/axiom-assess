-- Removes what release 16 added for policies and letters. Redeploy release 15 first: release 16 cannot run without it.
-- Refused once a policy is published, or there is a letter on request, a template or a request for one, or a numbered letter, since it would be lost:
-- then leave it, unused, and fix forward. Drafts of policies go.
-- Run with: npx prisma db execute --file prisma/migrations/9f_policies/undo.sql --schema prisma/schema.prisma
BEGIN;

SET LOCAL statement_timeout = '5s';
LOCK TABLE "Employee", "EmploymentPeriod", "PeopleGroup", "OrgItem", "LetterTemplate", "EmployeeFile", "LetterCount", "CompanyPolicy", "PolicyVersion", "PolicyAcceptance", "LetterRequest" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "PolicyVersion" WHERE "publishedAt" IS NOT NULL) OR EXISTS (SELECT 1 FROM "LetterRequest")
    OR EXISTS (SELECT 1 FROM "LetterTemplate" WHERE "purpose" = 'GENERAL') OR EXISTS (SELECT 1 FROM "EmployeeFile" WHERE "purpose" = 'GENERAL' OR "number" IS NOT NULL) THEN
    RAISE EXCEPTION 'published policies, letters or requests for one exist; undoing would lose them';
  END IF;
END $$;

DROP TABLE "LetterRequest", "PolicyAcceptance", "PolicyVersion", "CompanyPolicy", "LetterCount";
DROP FUNCTION policy_keep_version(), policy_keep_acceptance();
ALTER TABLE "PeopleGroup" DROP COLUMN "past";
ALTER TABLE "OrgItem" DROP COLUMN "past";
ALTER TABLE "EmployeeFile" DROP COLUMN "number", DROP COLUMN "madeFrom",
  DROP CONSTRAINT "EmployeeFile_purpose_check",
  ADD CONSTRAINT "EmployeeFile_purpose_check" CHECK ("purpose" IN ('CONFIRMATION', 'LEAVING') AND ("purpose" = 'LEAVING') = ("exitId" IS NOT NULL));
ALTER TABLE "LetterTemplate" DROP CONSTRAINT "LetterTemplate_askable_check", DROP COLUMN "askable",
  DROP CONSTRAINT "LetterTemplate_purpose_check",
  ADD CONSTRAINT "LetterTemplate_purpose_check" CHECK ("purpose" IN ('OFFER', 'CONFIRMATION', 'LEAVING'));

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '9f_policies';
COMMIT;
