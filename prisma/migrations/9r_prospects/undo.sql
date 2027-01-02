-- Removes what release 34 added for people with experience. Redeploy the release before first: release 34 cannot run without it. The release before also runs with it
-- in place. Refused while there is somebody with no job yet, or a fact about an applicant, since they would be lost: leave them, unused, and fix forward.
-- Run with: npx prisma db execute --file prisma/migrations/9r_prospects/undo.sql --schema prisma/schema.prisma
BEGIN;

SET LOCAL statement_timeout = '5s';
LOCK TABLE "Application", "Prospect", "ProspectFile" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "Prospect") OR EXISTS (SELECT 1 FROM "Application" WHERE num_nonnulls("years", "company", "jobTitle", "city", "noticeDays") > 0) THEN
    RAISE EXCEPTION 'people with no job yet, or facts about applicants, exist; undoing would lose them';
  END IF;
END $$;

DROP TABLE "ProspectFile", "Prospect";
ALTER TABLE "Application" DROP COLUMN "years", DROP COLUMN "company", DROP COLUMN "jobTitle", DROP COLUMN "city", DROP COLUMN "noticeDays";

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '9r_prospects';
COMMIT;
