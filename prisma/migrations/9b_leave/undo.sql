-- Removes what release 12 added for leave. Redeploy release 11 first: release 12 cannot run without it.
-- Refused once anyone has leave, since it would be lost: then leave it, unused, and fix forward. Settings (policies, patterns, holidays) go.
-- Run with: npx prisma db execute --file prisma/migrations/9b_leave/undo.sql --schema prisma/schema.prisma
BEGIN;

SET LOCAL statement_timeout = '5s';
LOCK TABLE "Employee", "OrgItem", "PeopleGroup", "ImportBatch", "LeaveRequest", "LeaveEntry" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "LeaveRequest") OR EXISTS (SELECT 1 FROM "LeaveEntry") THEN
    RAISE EXCEPTION 'leave has been recorded; undoing would lose it';
  END IF;
END $$;

DROP TABLE "LeaveFile", "LeaveEntry", "LeaveDay", "LeaveRequest", "LeaveRule", "LeaveType", "LeavePolicy", "HolidayPick", "Holiday", "PatternFor", "WorkPattern";
DROP FUNCTION leave_keep_entry();

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '9b_leave';
COMMIT;
