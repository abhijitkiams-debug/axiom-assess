-- Takes release 7's migration back. Redeploy release 6 first.
-- Refused while anyone has an employee sign-in: release 6 does not know the role and fails on every page that lists users.
-- Postgres cannot remove a word from a list, so EMPLOYEE stays in "Role", unused; release 6 is not affected by it.
-- Run with: npx prisma db execute --file prisma/migrations/6_everyone/undo.sql --schema prisma/schema.prisma
BEGIN;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "User" WHERE "role"::text = 'EMPLOYEE') THEN
    RAISE EXCEPTION 'employee sign-ins exist; release 6 cannot read them';
  END IF;
END $$;

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '6_everyone';
COMMIT;
