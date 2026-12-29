-- Removes what release 13 added for probation and exit. Redeploy release 12 first: release 13 cannot run without it.
-- Refused once there is an exit, a probation, an employee's letter or a template for one, since it would be lost: then leave it, unused, and fix forward.
-- Dates of leaving are on the record and stay.
-- Run with: npx prisma db execute --file prisma/migrations/9c_exit/undo.sql --schema prisma/schema.prisma
BEGIN;

SET LOCAL statement_timeout = '5s';
LOCK TABLE "Employee", "EmploymentPeriod", "LetterTemplate", "Probation", "Exit", "ExitTask", "EmployeeFile" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "Exit") OR EXISTS (SELECT 1 FROM "Probation") OR EXISTS (SELECT 1 FROM "EmployeeFile") THEN
    RAISE EXCEPTION 'exits, probations or letters exist; undoing would lose them';
  END IF;
  IF EXISTS (SELECT 1 FROM "LetterTemplate" WHERE "purpose" <> 'OFFER') THEN
    RAISE EXCEPTION 'letter templates for employees exist; undoing would turn them into offer letters';
  END IF;
END $$;

DROP TABLE "EmployeeFile", "ExitTask", "Exit", "Probation";
ALTER TABLE "LetterTemplate" DROP COLUMN "purpose";
-- The switch goes, so that probations don't start by themselves if release 13 comes back. Lengths and the checklist HR typed stay.
DELETE FROM "Setting" WHERE "key" = 'exit.probation';

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '9c_exit';
COMMIT;
