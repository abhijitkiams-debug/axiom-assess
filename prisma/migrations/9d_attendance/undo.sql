-- Removes what release 14 added for attendance. Redeploy release 13 first: release 14 cannot run without it.
-- Refused once there is a mark, a correction or a closed month, since it would be lost: then leave it, unused, and fix forward.
-- Rules, shifts, sites and which leave is given for working on a day off go: HR types them again.
-- Run with: npx prisma db execute --file prisma/migrations/9d_attendance/undo.sql --schema prisma/schema.prisma
BEGIN;

SET LOCAL statement_timeout = '5s';
LOCK TABLE "Employee", "OrgItem", "PeopleGroup", "ImportBatch", "LeaveType", "LeaveRule", "Shift", "AttendanceRule", "Site", "Mark", "MarkPlace", "DayFix", "Sheet", "SheetDay" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "Mark") OR EXISTS (SELECT 1 FROM "DayFix") OR EXISTS (SELECT 1 FROM "Sheet") THEN
    RAISE EXCEPTION 'marks, corrections or closed months exist; undoing would lose them';
  END IF;
END $$;

DROP TABLE "SheetDay", "Sheet", "DayFix", "MarkPlace", "Mark", "Site", "AttendanceRule", "Shift";
DROP FUNCTION attendance_keep_mark(), attendance_keep_sheet();
ALTER TABLE "LeaveRule" DROP COLUMN "forWorking";

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '9d_attendance';
COMMIT;
