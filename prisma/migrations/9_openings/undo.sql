-- Removes what release 10 added for openings. Redeploy release 9 first: release 10 cannot run without it.
-- Refused while any opening exists, since its applicants would go with it: then leave it, unused, and fix forward.
-- A company's new name and address stay. Run with: npx prisma db execute --file prisma/migrations/9_openings/undo.sql --schema prisma/schema.prisma
BEGIN;

SET LOCAL statement_timeout = '5s';
LOCK TABLE "Drive", "OrgItem", "User", "Company", "Comment", "Opening", "Application", "ApplicationFile" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "Opening") THEN
    RAISE EXCEPTION 'openings exist; undoing would delete them and everyone who applied';
  END IF;
END $$;

-- No openings, so no comment is about an application.
DROP TRIGGER "company_link_applicationId" ON "Comment";
ALTER TABLE "Comment" DROP COLUMN "applicationId", ALTER COLUMN "candidateId" SET NOT NULL;
DROP TABLE "ApplicationFile", "Application", "Opening";
REVOKE UPDATE ("name", "slug") ON "Company" FROM axiom_app;
DROP POLICY company_own ON "Company";

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '9_openings';
COMMIT;
