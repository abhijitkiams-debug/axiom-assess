-- Takes the import columns away (release 6). Redeploy release 5 first: release 6 cannot run without them.
-- Refused once anything was imported: release 5 can run with the columns in place, so then leave them.
-- Run with: npx prisma db execute --file prisma/migrations/5_moving_in/undo.sql --schema prisma/schema.prisma
BEGIN;

SET LOCAL lock_timeout = '5s';
LOCK TABLE "Employee", "ImportBatch" IN ACCESS EXCLUSIVE MODE;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "ImportBatch" UNION ALL SELECT 1 FROM "Employee" WHERE "knownFrom" IS NOT NULL OR "imported" IS NOT NULL) THEN
    RAISE EXCEPTION 'imports exist; removing the columns would lose what is known about them';
  END IF;
END $$;

ALTER TABLE "Employee" DROP COLUMN "knownFrom", DROP COLUMN "imported";
ALTER TABLE "ImportBatch" DROP COLUMN "state", DROP COLUMN "undo";

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '5_moving_in';
COMMIT;
