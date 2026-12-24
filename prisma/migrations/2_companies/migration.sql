-- Release 2 of hrms-foundation: every record is marked as belonging to our company ("home"). The app does not use it yet.
-- Runs as one transaction. The constant default is instant: Postgres rewrites no rows. Way back: undo.sql.

-- Take every lock in one statement, so waiting for busy tables is limited to 5 seconds in total. After this nothing waits.
SET LOCAL statement_timeout = '5s';
LOCK TABLE "Assessment", "AssessmentAssignment", "AssessmentCandidate", "AssessmentMember", "Attempt", "AuditLog", "CalendarConnection", "CandidateProfile", "CandidateVariant", "College", "Comment", "Drive", "DriveCollege", "DriveRound", "EmailLog", "InterviewBooking", "JobRole", "ProctorEvent", "Question", "ResumeFile", "Retest", "RoundDecision", "Scorecard", "Setting", "StudentJobRole", "Subject", "User" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

CREATE TYPE "CompanyStatus" AS ENUM ('ACTIVE', 'SUSPENDED');

CREATE TABLE "Company" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "status" "CompanyStatus" NOT NULL DEFAULT 'ACTIVE',
    "timeZone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Company_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Company_slug_key" ON "Company"("slug");
INSERT INTO "Company" ("id", "name", "slug") VALUES ('home', 'Our company', 'home');

CREATE TABLE "SupportAccess" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "requestedById" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "minutes" INTEGER NOT NULL DEFAULT 60,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SupportAccess_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SupportAccess_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "SupportAccess_companyId_createdAt_idx" ON "SupportAccess"("companyId", "createdAt");

ALTER TABLE "Assessment" ADD COLUMN "companyId" TEXT NOT NULL DEFAULT 'home';
ALTER TABLE "AssessmentAssignment" ADD COLUMN "companyId" TEXT NOT NULL DEFAULT 'home';
ALTER TABLE "AssessmentCandidate" ADD COLUMN "companyId" TEXT NOT NULL DEFAULT 'home';
ALTER TABLE "AssessmentMember" ADD COLUMN "companyId" TEXT NOT NULL DEFAULT 'home';
ALTER TABLE "Attempt" ADD COLUMN "companyId" TEXT NOT NULL DEFAULT 'home';
ALTER TABLE "AuditLog" ADD COLUMN "companyId" TEXT NOT NULL DEFAULT 'home';
ALTER TABLE "CalendarConnection" ADD COLUMN "companyId" TEXT NOT NULL DEFAULT 'home';
ALTER TABLE "CandidateProfile" ADD COLUMN "companyId" TEXT NOT NULL DEFAULT 'home';
ALTER TABLE "CandidateVariant" ADD COLUMN "companyId" TEXT NOT NULL DEFAULT 'home';
ALTER TABLE "College" ADD COLUMN "companyId" TEXT NOT NULL DEFAULT 'home';
ALTER TABLE "Comment" ADD COLUMN "companyId" TEXT NOT NULL DEFAULT 'home';
ALTER TABLE "Drive" ADD COLUMN "companyId" TEXT NOT NULL DEFAULT 'home';
ALTER TABLE "DriveCollege" ADD COLUMN "companyId" TEXT NOT NULL DEFAULT 'home';
ALTER TABLE "DriveRound" ADD COLUMN "companyId" TEXT NOT NULL DEFAULT 'home';
ALTER TABLE "EmailLog" ADD COLUMN "companyId" TEXT NOT NULL DEFAULT 'home';
ALTER TABLE "InterviewBooking" ADD COLUMN "companyId" TEXT NOT NULL DEFAULT 'home';
ALTER TABLE "JobRole" ADD COLUMN "companyId" TEXT NOT NULL DEFAULT 'home';
ALTER TABLE "ProctorEvent" ADD COLUMN "companyId" TEXT NOT NULL DEFAULT 'home';
ALTER TABLE "Question" ADD COLUMN "companyId" TEXT NOT NULL DEFAULT 'home';
ALTER TABLE "ResumeFile" ADD COLUMN "companyId" TEXT NOT NULL DEFAULT 'home';
ALTER TABLE "Retest" ADD COLUMN "companyId" TEXT NOT NULL DEFAULT 'home';
ALTER TABLE "RoundDecision" ADD COLUMN "companyId" TEXT NOT NULL DEFAULT 'home';
ALTER TABLE "Scorecard" ADD COLUMN "companyId" TEXT NOT NULL DEFAULT 'home';
ALTER TABLE "Setting" ADD COLUMN "companyId" TEXT NOT NULL DEFAULT 'home';
ALTER TABLE "StudentJobRole" ADD COLUMN "companyId" TEXT NOT NULL DEFAULT 'home';
ALTER TABLE "Subject" ADD COLUMN "companyId" TEXT NOT NULL DEFAULT 'home';
ALTER TABLE "User" ADD COLUMN "companyId" TEXT NOT NULL DEFAULT 'home';

-- Unique per company. The old unique-everywhere keys stay until release 4, so release 1 keeps working.
CREATE UNIQUE INDEX "College_companyId_code_key" ON "College"("companyId", "code");
CREATE UNIQUE INDEX "JobRole_companyId_name_key" ON "JobRole"("companyId", "name");
CREATE UNIQUE INDEX "Question_companyId_code_key" ON "Question"("companyId", "code");
CREATE UNIQUE INDEX "Setting_companyId_key_key" ON "Setting"("companyId", "key");
CREATE UNIQUE INDEX "Subject_companyId_name_key" ON "Subject"("companyId", "name");
CREATE UNIQUE INDEX "User_companyId_email_key" ON "User"("companyId", "email");
CREATE UNIQUE INDEX "User_companyId_loginId_key" ON "User"("companyId", "loginId");

-- Recorded in the same transaction as the change, so "unfinished" always means "nothing was applied" (scripts/migrate.mjs
-- relies on it). Prisma records it again afterwards. The table is missing only in Prisma's own scratch databases.
DO $$ BEGIN
  IF to_regclass('"_prisma_migrations"') IS NOT NULL THEN
    UPDATE "_prisma_migrations" SET "finished_at" = now(), "applied_steps_count" = 1
    WHERE "migration_name" = '2_companies' AND "finished_at" IS NULL AND "rolled_back_at" IS NULL;
  END IF;
END $$;
