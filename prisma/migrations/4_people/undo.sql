-- Removes the employee tables (release 5). Redeploy release 3 first: release 5 cannot run without them.
-- Refused while they hold anything: then leave them, unused.
-- Run with: npx prisma db execute --file prisma/migrations/4_people/undo.sql --schema prisma/schema.prisma
BEGIN;

SET LOCAL statement_timeout = '5s';
LOCK TABLE "User", "OrgItem", "Employee", "EmploymentPeriod", "EmploymentChange", "EmployeePrivate", "EmployeeAccess", "PeopleGroup", "ImportBatch", "ImportMapping" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "OrgItem" UNION ALL SELECT 1 FROM "Employee" UNION ALL SELECT 1 FROM "EmployeeAccess" UNION ALL SELECT 1 FROM "PeopleGroup"
             UNION ALL SELECT 1 FROM "ImportBatch" UNION ALL SELECT 1 FROM "ImportMapping") THEN
    RAISE EXCEPTION 'employee records exist; removing the tables would delete them';
  END IF;
  IF EXISTS (SELECT 1 FROM "_prisma_migrations" WHERE "migration_name" = '5_moving_in' AND "rolled_back_at" IS NULL) THEN
    RAISE EXCEPTION 'undo 5_moving_in first';
  END IF;
END $$;

DROP FUNCTION IF EXISTS employees_as_of(DATE);
DROP TABLE "EmploymentChange", "EmploymentPeriod", "EmployeePrivate", "EmployeeAccess", "Employee", "OrgItem", "PeopleGroup", "ImportBatch", "ImportMapping";
DROP FUNCTION people_new_change();
DROP FUNCTION people_keep_change();
DROP TYPE "OrgKind", "DatedField", "EmploymentType";

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '4_people';
COMMIT;
