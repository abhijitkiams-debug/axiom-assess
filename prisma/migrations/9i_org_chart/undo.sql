-- Removes what release 20 added for the organisation chart. Redeploy release 19 first: release 20 cannot run without it. Release 19 also runs with it in place.
-- Refused once there is a photo or a head of a department, since they would be lost: leave them, unused, and fix forward.
-- Run with: npx prisma db execute --file prisma/migrations/9i_org_chart/undo.sql --schema prisma/schema.prisma
BEGIN;

SET LOCAL statement_timeout = '5s';
LOCK TABLE "Employee", "OrgItem", "EmployeePhoto" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "EmployeePhoto") OR EXISTS (SELECT 1 FROM "OrgItem" WHERE "headId" IS NOT NULL) THEN
    RAISE EXCEPTION 'photos or heads of departments exist; undoing would lose them';
  END IF;
END $$;

DROP TABLE "EmployeePhoto";
DROP TRIGGER "company_link_headId" ON "OrgItem";
ALTER TABLE "OrgItem" DROP COLUMN "headId";

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '9i_org_chart';
COMMIT;
