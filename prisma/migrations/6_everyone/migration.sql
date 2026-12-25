-- Release 7 of hrms-foundation: a sign-in for every employee (DESIGN-PART-B section 6). One new word in the list of roles;
-- no table or row changes, and release 6 keeps working on it until the first employee gets a sign-in. Way back: undo.sql.
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'EMPLOYEE';

-- Recorded in the same transaction as the change, so "unfinished" always means "nothing was applied" (scripts/migrate.mjs).
DO $$ BEGIN
  IF to_regclass('"_prisma_migrations"') IS NOT NULL THEN
    UPDATE "_prisma_migrations" SET "finished_at" = now(), "applied_steps_count" = 1
    WHERE "migration_name" = '6_everyone' AND "finished_at" IS NULL AND "rolled_back_at" IS NULL;
  END IF;
END $$;
