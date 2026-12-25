-- Release 6 of hrms-foundation: moving in from a spreadsheet (DESIGN-PART-B section 5). Four empty columns on two locked tables;
-- no row changes, so release 5 keeps working on it. Way back: undo.sql, only while nothing was imported.
SET LOCAL lock_timeout = '5s';

-- The first day their work is known here. Empty: known since they joined.
ALTER TABLE "Employee" ADD COLUMN "knownFrom" DATE;
-- What the last import said about them, sealed. It tells "changed in the old system" from "changed here".
ALTER TABLE "Employee" ADD COLUMN "imported" TEXT;
-- The choices made so far and, once confirmed, the check sheet.
ALTER TABLE "ImportBatch" ADD COLUMN "state" JSONB NOT NULL DEFAULT '{}';
-- What undoing it needs, sealed.
ALTER TABLE "ImportBatch" ADD COLUMN "undo" BYTEA;

SET LOCAL lock_timeout = 0;

-- Recorded in the same transaction as the change, so "unfinished" always means "nothing was applied" (scripts/migrate.mjs).
DO $$ BEGIN
  IF to_regclass('"_prisma_migrations"') IS NOT NULL THEN
    UPDATE "_prisma_migrations" SET "finished_at" = now(), "applied_steps_count" = 1
    WHERE "migration_name" = '5_moving_in' AND "finished_at" IS NULL AND "rolled_back_at" IS NULL;
  END IF;
END $$;
