-- Release 22: interviews that arrange themselves (specs/features/hiring-plan, DESIGN sections 2 and 4). One new table, locked like the rest (3_lock), columns
-- that are empty for every old interview (scripts/numbers.sql sees no change), and two rules against overlaps. Runs after 9j_hiring_plan.
-- Way back: release-held.sql, then redeploy release 21, which doesn't know "held". undo.sql takes everything away.

-- For matching a person and a stretch of time in one rule.
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- The rules briefly stop reads and writes of interviews. Waiting for that is limited to 5 seconds; after it nothing waits.
SET LOCAL statement_timeout = '5s';
LOCK TABLE "User", "InterviewBooking" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

-- Nothing below may name it: a value is only known once its transaction is over.
ALTER TYPE "BookingStatus" ADD VALUE 'HELD';

ALTER TABLE "InterviewBooking" ADD COLUMN "askedAt" TIMESTAMP(3), -- when the present time was put to both; empty: a person set it, and nobody is asked
    ADD COLUMN "interviewerYesAt" TIMESTAMP(3),
    ADD COLUMN "studentYesAt" TIMESTAMP(3),
    ADD COLUMN "interviewerSince" TIMESTAMP(3), -- since when each has been asked without an answer; a new time proposed the same day doesn't start it afresh
    ADD COLUMN "studentSince" TIMESTAMP(3),
    ADD COLUMN "changes" INTEGER,
    ADD COLUMN "tried" TEXT[], -- interviewers who didn't answer
    ADD COLUMN "why" TEXT, -- of a cancelled one: AGAIN, the plan may propose anew; empty, HR cancelled it; the others wait for HR
    ADD CONSTRAINT "InterviewBooking_changes_check" CHECK ("changes" BETWEEN 0 AND 3),
    ADD CONSTRAINT "InterviewBooking_why_check" CHECK ("why" IN ('AGAIN', 'SILENT', 'CHANGES', 'GONE', 'MISSED')),
    -- One interview at a time for each of the two, held ones included. One that is over with its scorecard sent takes no time any more.
    ADD CONSTRAINT "InterviewBooking_interviewer_time" EXCLUDE USING gist ("interviewerId" WITH =, tsrange("startsAt", "startsAt" + "minutes" * interval '1 minute') WITH &&) WHERE ("status" NOT IN ('CANCELLED', 'DONE')),
    ADD CONSTRAINT "InterviewBooking_student_time" EXCLUDE USING gist ("studentId" WITH =, tsrange("startsAt", "startsAt" + "minutes" * interval '1 minute') WITH &&) WHERE ("status" NOT IN ('CANCELLED', 'DONE'));

-- When an interviewer takes interviews: [{ "day": 1 Monday to 7, "from", "to": minutes after midnight, Indian time }].
CREATE TABLE "InterviewHours" (
    "userId" TEXT NOT NULL,
    "hours" JSONB NOT NULL,
    "most" INTEGER NOT NULL,
    "link" TEXT,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "InterviewHours_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "InterviewHours_most_check" CHECK ("most" BETWEEN 1 AND 12),
    CONSTRAINT "InterviewHours_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- The lock and the link check, exactly as 3_lock gives every other table.
ALTER TABLE "InterviewHours" ENABLE ROW LEVEL SECURITY;
CREATE POLICY company ON "InterviewHours" USING ("companyId" = app_company()) WITH CHECK ("companyId" = app_company());
GRANT SELECT, INSERT, UPDATE, DELETE ON "InterviewHours" TO axiom_app;
CREATE TRIGGER "company_link_userId" BEFORE INSERT OR UPDATE OF "userId" ON "InterviewHours" FOR EACH ROW EXECUTE FUNCTION app_check_link('userId', 'User', 'id');

-- Recorded in the same transaction as the change, so "unfinished" always means "nothing was applied" (scripts/migrate.mjs).
DO $$ BEGIN
  IF to_regclass('"_prisma_migrations"') IS NOT NULL THEN
    UPDATE "_prisma_migrations" SET "finished_at" = now(), "applied_steps_count" = 1
    WHERE "migration_name" = '9k_interview_times' AND "finished_at" IS NULL AND "rolled_back_at" IS NULL;
  END IF;
END $$;
