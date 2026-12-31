-- Removes what release 24 added for mandates. Run before-release-22.sql and redeploy release 22 first: release 24 cannot run without it. Release 22 also runs with it in place.
-- Refused once there are recruiters, mandates, their people's details or lists, since they would be lost: leave them, unused, and fix forward.
-- Postgres cannot remove a word from a list, so RECRUITER stays in "Role", unused; release 22 is not affected by it.
-- Run with: npx prisma db execute --file prisma/migrations/9l_mandates/undo.sql --schema prisma/schema.prisma
BEGIN;

SET LOCAL statement_timeout = '5s';
LOCK TABLE "User", "ImportBatch", "Opening", "Application", "FieldItem", "Mandate", "FieldDetail", "FieldException" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "User" WHERE "role"::text = 'RECRUITER') OR EXISTS (SELECT 1 FROM "FieldItem") OR EXISTS (SELECT 1 FROM "Mandate")
    OR EXISTS (SELECT 1 FROM "FieldDetail") OR EXISTS (SELECT 1 FROM "FieldException") THEN
    RAISE EXCEPTION 'recruiters, mandates or their lists exist; undoing would lose them';
  END IF;
END $$;

DROP TABLE "FieldException", "FieldDetail", "Mandate", "FieldItem";
DROP INDEX "Application_phone_idx";

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '9l_mandates';
COMMIT;
