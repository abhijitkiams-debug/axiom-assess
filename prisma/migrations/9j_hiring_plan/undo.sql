-- Removes what release 21 added for the hiring plan. Redeploy release 20 first: release 21 cannot run without it. Release 20 also runs with it in place.
-- Refused once there is a plan, a move by the plan, a yes to being kept or an interview picture, since they would be lost: leave them, unused, and fix forward.
-- Run with: npx prisma db execute --file prisma/migrations/9j_hiring_plan/undo.sql --schema prisma/schema.prisma
BEGIN;

SET LOCAL statement_timeout = '5s';
LOCK TABLE "JobRole", "Assessment", "Drive", "DriveRound", "RoundDecision", "InterviewBooking", "Application", "PlanRound", "InterviewProof" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "PlanRound") OR EXISTS (SELECT 1 FROM "InterviewProof") OR EXISTS (SELECT 1 FROM "DriveRound" WHERE "moves" = 'PLAN')
    OR EXISTS (SELECT 1 FROM "RoundDecision" WHERE "rule" IS NOT NULL) OR EXISTS (SELECT 1 FROM "Application" WHERE "keepAt" IS NOT NULL) THEN
    RAISE EXCEPTION 'plans, moves by the plan, kept details or interview pictures exist; undoing would lose them';
  END IF;
END $$;

DROP TABLE "PlanRound", "InterviewProof";
DROP INDEX "AuditLog_entityId_createdAt_idx";
ALTER TABLE "DriveRound" DROP COLUMN "mark", DROP COLUMN "minutes", DROP COLUMN "interviewerIds", DROP COLUMN "proof", DROP COLUMN "days", DROP COLUMN "moves";
ALTER TABLE "RoundDecision" DROP COLUMN "rule";
ALTER TABLE "Drive" DROP COLUMN "movesPausedAt";
ALTER TABLE "Application" DROP COLUMN "movesPausedAt", DROP COLUMN "keepText", DROP COLUMN "keepAt", DROP COLUMN "linkById";

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '9j_hiring_plan';
COMMIT;
