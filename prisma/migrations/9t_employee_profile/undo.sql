-- Removes what release 36 added for employees' About, identity and papers. Redeploy the release before first: release 36 cannot run without it. The release before also
-- runs with it in place. Refused while anybody has any of it, and says how many people that is: leave it, unused, and fix forward.
-- Run with: npx prisma db execute --file prisma/migrations/9t_employee_profile/undo.sql --schema prisma/schema.prisma
BEGIN;

SET LOCAL statement_timeout = '5s';
LOCK TABLE "Employee", "EmployeePrivate", "EmployeeProfile", "EmployeeIdentity", "EmployeePaper" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

DO $$ DECLARE n INTEGER; BEGIN
  SELECT count(*) INTO n FROM (SELECT "employeeId" FROM "EmployeeProfile" UNION SELECT "employeeId" FROM "EmployeeIdentity" UNION SELECT "employeeId" FROM "EmployeePrivate" WHERE "more" IS NOT NULL) x;
  IF n > 0 THEN
    RAISE EXCEPTION 'About, papers or further private details of % employees exist; undoing would lose them', n;
  END IF;
END $$;

DROP TABLE "EmployeePaper", "EmployeeIdentity", "EmployeeProfile";
ALTER TABLE "EmployeePrivate" DROP COLUMN "more";

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '9t_employee_profile';
COMMIT;
