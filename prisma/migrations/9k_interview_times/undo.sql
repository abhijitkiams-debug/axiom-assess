-- Removes what release 22 added for interview times. Run release-held.sql and redeploy release 21 first: release 22 cannot run without it. Release 21 also runs with it in place.
-- Refused once there are held times, an interviewer's hours or arranged interviews, since they would be lost: leave them, unused, and fix forward.
-- Run with: npx prisma db execute --file prisma/migrations/9k_interview_times/undo.sql --schema prisma/schema.prisma
BEGIN;

SET LOCAL statement_timeout = '5s';
LOCK TABLE "User", "InterviewBooking", "InterviewHours" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "InterviewHours") OR EXISTS (SELECT 1 FROM "InterviewBooking" WHERE "status" = 'HELD' OR "askedAt" IS NOT NULL OR "why" IS NOT NULL) THEN
    RAISE EXCEPTION 'held times, interviewers'' hours or arranged interviews exist; undoing would lose them';
  END IF;
END $$;

DROP TABLE "InterviewHours";
ALTER TABLE "InterviewBooking" DROP CONSTRAINT "InterviewBooking_interviewer_time", DROP CONSTRAINT "InterviewBooking_student_time",
    DROP COLUMN "askedAt", DROP COLUMN "interviewerYesAt", DROP COLUMN "studentYesAt", DROP COLUMN "interviewerSince", DROP COLUMN "studentSince", DROP COLUMN "changes", DROP COLUMN "tried", DROP COLUMN "why";
-- A value can't be taken out of a type, so the type is made anew.
ALTER TABLE "InterviewBooking" ALTER COLUMN "status" DROP DEFAULT;
ALTER TYPE "BookingStatus" RENAME TO "BookingStatus_was";
CREATE TYPE "BookingStatus" AS ENUM ('BOOKED', 'CANCELLED', 'DONE');
ALTER TABLE "InterviewBooking" ALTER COLUMN "status" TYPE "BookingStatus" USING "status"::text::"BookingStatus", ALTER COLUMN "status" SET DEFAULT 'BOOKED';
DROP TYPE "BookingStatus_was";
DROP EXTENSION btree_gist;

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '9k_interview_times';
COMMIT;
