-- Removes what release 15 added for rosters. Redeploy release 14 first: release 15 cannot run without it. People fall back to their pattern.
-- Refused once a roster is published, a swap is asked or overtime is answered, since it would be lost: then leave it, unused, and fix forward.
-- Drafts of rosters go.
-- Run with: npx prisma db execute --file prisma/migrations/9e_rosters/undo.sql --schema prisma/schema.prisma
BEGIN;

SET LOCAL statement_timeout = '5s';
LOCK TABLE "Employee", "Shift", "SheetDay", "RosterDay", "Swap", "Overtime" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "RosterDay" WHERE "publishedAt" IS NOT NULL) OR EXISTS (SELECT 1 FROM "Swap") OR EXISTS (SELECT 1 FROM "Overtime") OR EXISTS (SELECT 1 FROM "SheetDay" WHERE "overtime" > 0) THEN
    RAISE EXCEPTION 'published rosters, swaps or overtime exist; undoing would lose them';
  END IF;
END $$;

DROP TABLE "Overtime", "Swap", "RosterDay";
ALTER TABLE "SheetDay" DROP COLUMN "overtime";

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '9e_rosters';
COMMIT;
