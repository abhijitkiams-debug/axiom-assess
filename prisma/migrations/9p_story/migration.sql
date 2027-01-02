-- Release 31: the employee timeline (specs/features/employee-timeline, DESIGN section 8). Adds only: a mark on a change that was a promotion, documents
-- HR adds from before Axiom, and promotion letters. No new table, so the company lock (3_lock) covers all of it. No row of today changes. Runs after 9o_agent.
-- Way back: redeploy release 30, which runs with this in place. undo.sql takes it all away while none of it is used.

-- Waiting for the tables is limited to 5 seconds; after it nothing waits.
SET LOCAL statement_timeout = '5s';
LOCK TABLE "EmploymentChange", "EmployeeFile", "LetterTemplate" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

-- people_keep_change leaves this column alone on purpose: HR may mark an older change later (FR-C2). Every mark is in the audit log.
ALTER TABLE "EmploymentChange" ADD COLUMN "promotion" BOOLEAN NOT NULL DEFAULT false,
  ADD CONSTRAINT "EmploymentChange_promotion_check" CHECK (NOT "promotion" OR "field" IN ('GRADE', 'DESIGNATION'));

ALTER TABLE "EmployeeFile" ADD COLUMN "added" BOOLEAN NOT NULL DEFAULT false, -- by HR, from before Axiom or from elsewhere
  ADD COLUMN "datedOn" DATE, -- the day on an added one
  ADD COLUMN "promotedOn" DATE, -- the promotion a letter made here is about
  DROP CONSTRAINT "EmployeeFile_purpose_check",
  ADD CONSTRAINT "EmployeeFile_purpose_check" CHECK ("purpose" IN ('CONFIRMATION', 'LEAVING', 'GENERAL', 'PROMOTION', 'OFFER', 'APPOINTMENT', 'OTHER') AND ("purpose" = 'LEAVING') = ("exitId" IS NOT NULL)),
  DROP CONSTRAINT "EmployeeFile_type_check",
  ADD CONSTRAINT "EmployeeFile_type_check" CHECK ("type" = 'pdf' OR ("added" AND "type" IN ('jpg', 'png'))),
  ADD CONSTRAINT "EmployeeFile_added_check" CHECK ("added" = ("datedOn" IS NOT NULL)
    AND CASE WHEN "added" THEN "number" IS NULL AND "purpose" IN ('OFFER', 'APPOINTMENT', 'CONFIRMATION', 'PROMOTION', 'OTHER') ELSE "purpose" NOT IN ('OFFER', 'APPOINTMENT', 'OTHER') END),
  ADD CONSTRAINT "EmployeeFile_promoted_check" CHECK (("promotedOn" IS NOT NULL) = ("purpose" = 'PROMOTION' AND NOT "added"));
-- The same file once for a person.
CREATE UNIQUE INDEX "EmployeeFile_added_once" ON "EmployeeFile"("employeeId", "sha256") WHERE "added";

ALTER TABLE "LetterTemplate" DROP CONSTRAINT "LetterTemplate_purpose_check",
  ADD CONSTRAINT "LetterTemplate_purpose_check" CHECK ("purpose" IN ('OFFER', 'CONFIRMATION', 'LEAVING', 'GENERAL', 'PROMOTION'));

-- Recorded in the same transaction as the change, so "unfinished" always means "nothing was applied" (scripts/migrate.mjs).
DO $$ BEGIN
  IF to_regclass('"_prisma_migrations"') IS NOT NULL THEN
    UPDATE "_prisma_migrations" SET "finished_at" = now(), "applied_steps_count" = 1
    WHERE "migration_name" = '9p_story' AND "finished_at" IS NULL AND "rolled_back_at" IS NULL;
  END IF;
END $$;
