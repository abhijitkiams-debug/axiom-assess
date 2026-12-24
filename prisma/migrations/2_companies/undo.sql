-- Undoes 2_companies. Deploy release 1 first; it runs with or without these columns, so this is only needed to remove them.
-- Refuses once a second company exists: dropping the columns would mix its records with ours.
BEGIN;
SET LOCAL lock_timeout = '5s';

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "Company" WHERE "id" <> 'home') THEN
    RAISE EXCEPTION 'another company exists; undoing this would mix its records with ours';
  END IF;
END $$;

-- Dropping a column also drops its per-company unique key.
ALTER TABLE "Assessment" DROP COLUMN "companyId";
ALTER TABLE "AssessmentAssignment" DROP COLUMN "companyId";
ALTER TABLE "AssessmentCandidate" DROP COLUMN "companyId";
ALTER TABLE "AssessmentMember" DROP COLUMN "companyId";
ALTER TABLE "Attempt" DROP COLUMN "companyId";
ALTER TABLE "AuditLog" DROP COLUMN "companyId";
ALTER TABLE "CalendarConnection" DROP COLUMN "companyId";
ALTER TABLE "CandidateProfile" DROP COLUMN "companyId";
ALTER TABLE "CandidateVariant" DROP COLUMN "companyId";
ALTER TABLE "College" DROP COLUMN "companyId";
ALTER TABLE "Comment" DROP COLUMN "companyId";
ALTER TABLE "Drive" DROP COLUMN "companyId";
ALTER TABLE "DriveCollege" DROP COLUMN "companyId";
ALTER TABLE "DriveRound" DROP COLUMN "companyId";
ALTER TABLE "EmailLog" DROP COLUMN "companyId";
ALTER TABLE "InterviewBooking" DROP COLUMN "companyId";
ALTER TABLE "JobRole" DROP COLUMN "companyId";
ALTER TABLE "ProctorEvent" DROP COLUMN "companyId";
ALTER TABLE "Question" DROP COLUMN "companyId";
ALTER TABLE "ResumeFile" DROP COLUMN "companyId";
ALTER TABLE "Retest" DROP COLUMN "companyId";
ALTER TABLE "RoundDecision" DROP COLUMN "companyId";
ALTER TABLE "Scorecard" DROP COLUMN "companyId";
ALTER TABLE "Setting" DROP COLUMN "companyId";
ALTER TABLE "StudentJobRole" DROP COLUMN "companyId";
ALTER TABLE "Subject" DROP COLUMN "companyId";
ALTER TABLE "User" DROP COLUMN "companyId";

DROP TABLE "SupportAccess";
DROP TABLE "Company";
DROP TYPE "CompanyStatus";

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '2_companies';
COMMIT;
