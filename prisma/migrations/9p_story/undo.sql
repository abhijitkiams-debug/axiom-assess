-- Removes what release 31 added for the employee timeline. Redeploy release 30 first: release 31 cannot run without it. Release 30 also runs with it in place.
-- Refused once there is something to lose: leave it, unused, and fix forward.
-- Run with: npx prisma db execute --file prisma/migrations/9p_story/undo.sql --schema prisma/schema.prisma
BEGIN;

SET LOCAL statement_timeout = '5s';
LOCK TABLE "EmploymentChange", "EmployeeFile", "LetterTemplate" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "EmploymentChange" WHERE "promotion") OR EXISTS (SELECT 1 FROM "EmployeeFile" WHERE "added" OR "purpose" = 'PROMOTION') OR EXISTS (SELECT 1 FROM "LetterTemplate" WHERE "purpose" = 'PROMOTION') THEN
    RAISE EXCEPTION 'promotions or added documents exist; undoing would lose them';
  END IF;
END $$;

DROP INDEX "EmployeeFile_added_once";
ALTER TABLE "EmploymentChange" DROP CONSTRAINT "EmploymentChange_promotion_check", DROP COLUMN "promotion";
ALTER TABLE "EmployeeFile" DROP CONSTRAINT "EmployeeFile_promoted_check", DROP CONSTRAINT "EmployeeFile_added_check", DROP CONSTRAINT "EmployeeFile_type_check", DROP CONSTRAINT "EmployeeFile_purpose_check",
  DROP COLUMN "promotedOn", DROP COLUMN "datedOn", DROP COLUMN "added",
  ADD CONSTRAINT "EmployeeFile_type_check" CHECK ("type" = 'pdf'),
  ADD CONSTRAINT "EmployeeFile_purpose_check" CHECK ("purpose" IN ('CONFIRMATION', 'LEAVING', 'GENERAL') AND ("purpose" = 'LEAVING') = ("exitId" IS NOT NULL));
ALTER TABLE "LetterTemplate" DROP CONSTRAINT "LetterTemplate_purpose_check",
  ADD CONSTRAINT "LetterTemplate_purpose_check" CHECK ("purpose" IN ('OFFER', 'CONFIRMATION', 'LEAVING', 'GENERAL'));

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '9p_story';
COMMIT;
