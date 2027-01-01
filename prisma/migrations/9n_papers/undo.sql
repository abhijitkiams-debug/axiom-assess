-- Removes what release 26 added for papers. Redeploy release 25 first: release 26 cannot run without it. Release 25 also runs with it in place.
-- Refused once there is something to lose: leave it, unused, and fix forward.
-- Run with: npx prisma db execute --file prisma/migrations/9n_papers/undo.sql --schema prisma/schema.prisma
BEGIN;

SET LOCAL statement_timeout = '5s';
LOCK TABLE "Application", "Mandate", "FieldIdentity", "Paper", "Pack" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "FieldIdentity") OR EXISTS (SELECT 1 FROM "Paper") OR EXISTS (SELECT 1 FROM "Pack") OR EXISTS (SELECT 1 FROM "Mandate" WHERE "verification") THEN
    RAISE EXCEPTION 'consents, papers, packs or mandates that ask for a verification exist; undoing would lose them';
  END IF;
END $$;

DROP TABLE "Paper", "FieldIdentity", "Pack";
DROP FUNCTION paper_keep_pack();
ALTER TABLE "Mandate" DROP COLUMN "verification";

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '9n_papers';
COMMIT;
