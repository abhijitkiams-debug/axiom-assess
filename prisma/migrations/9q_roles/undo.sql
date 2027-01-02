-- Removes what release 33 added for a company's own roles. Run before-going-back.sql and redeploy the release before first: release 33 cannot run without it.
-- The release before also runs with it in place. Refused once a company has roles or accounts with one, since they would be lost: leave them, unused, and fix forward.
-- Postgres cannot remove a word from a list, so STAFF stays in "Role", unused; the release before is not affected by it.
-- Run with: npx prisma db execute --file prisma/migrations/9q_roles/undo.sql --schema prisma/schema.prisma
BEGIN;

SET LOCAL statement_timeout = '5s';
LOCK TABLE "User", "Opening", "StaffRole", "StaffAccess", "OpeningPerson" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "User" WHERE "role"::text = 'STAFF') OR EXISTS (SELECT 1 FROM "StaffRole") OR EXISTS (SELECT 1 FROM "OpeningPerson") THEN
    RAISE EXCEPTION 'a company''s own roles exist; undoing would lose them';
  END IF;
END $$;

DROP TABLE "OpeningPerson", "StaffAccess", "StaffRole";

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '9q_roles';
COMMIT;
