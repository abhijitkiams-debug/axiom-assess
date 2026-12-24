-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "public"."Role" AS ENUM ('SUPER_ADMIN', 'COLLEGE_ADMIN', 'CANDIDATE', 'HR', 'INTERVIEWER', 'VIEWER');

-- CreateEnum
CREATE TYPE "public"."QuestionCategory" AS ENUM ('NUMERICAL_SERIES', 'ARITHMETIC_REASONING', 'LOGICAL_DEDUCTION', 'ABSTRACT_MATRIX', 'VERBAL_REASONING', 'CODING_DECODING', 'SPATIAL_REASONING', 'PATTERN_RECOGNITION');

-- CreateEnum
CREATE TYPE "public"."DifficultySource" AS ENUM ('AUTHOR', 'AI', 'DEFAULT');

-- CreateEnum
CREATE TYPE "public"."AssessmentKind" AS ENUM ('APTITUDE', 'DSA_LLD');

-- CreateEnum
CREATE TYPE "public"."DsaSection" AS ENUM ('MEDIUM_DSA', 'HARD_DSA', 'LLD');

-- CreateEnum
CREATE TYPE "public"."VariantSource" AS ENUM ('HR', 'AUTO');

-- CreateEnum
CREATE TYPE "public"."QuestionSource" AS ENUM ('GENERATED', 'AI_DRAFT', 'MANUAL');

-- CreateEnum
CREATE TYPE "public"."AttemptStatus" AS ENUM ('IN_PROGRESS', 'SUBMITTED', 'AUTO_SUBMITTED', 'TERMINATED', 'INVALIDATED');

-- CreateEnum
CREATE TYPE "public"."Severity" AS ENUM ('INFO', 'LOW', 'MEDIUM', 'HIGH');

-- CreateEnum
CREATE TYPE "public"."ReviewStatus" AS ENUM ('PENDING', 'CONFIRMED', 'DISMISSED');

-- CreateEnum
CREATE TYPE "public"."OrgType" AS ENUM ('COMPANY', 'COLLEGE', 'SCHOOL', 'OTHER');

-- CreateEnum
CREATE TYPE "public"."DriveStatus" AS ENUM ('DRAFT', 'RUNNING', 'CLOSED');

-- CreateEnum
CREATE TYPE "public"."RoundKind" AS ENUM ('TEST', 'INTERVIEW');

-- CreateEnum
CREATE TYPE "public"."RoundDecisionKind" AS ENUM ('SHORTLISTED', 'NOT_SHORTLISTED', 'PASS', 'FAIL');

-- CreateEnum
CREATE TYPE "public"."BookingStatus" AS ENUM ('BOOKED', 'CANCELLED', 'DONE');

-- CreateEnum
CREATE TYPE "public"."Recommendation" AS ENUM ('HIRE', 'NO_HIRE', 'HOLD');

-- CreateTable
CREATE TABLE "public"."College" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "city" TEXT,
    "departments" TEXT[],
    "batches" TEXT[],
    "placementContactName" TEXT,
    "placementContactEmail" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "College_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."User" (
    "id" TEXT NOT NULL,
    "email" TEXT,
    "loginId" TEXT,
    "passwordHash" TEXT NOT NULL,
    "passwordChangedAt" TIMESTAMP(3),
    "name" TEXT NOT NULL,
    "role" "public"."Role" NOT NULL,
    "collegeId" TEXT,
    "department" TEXT,
    "batch" TEXT,
    "rollNumber" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "mustChangePassword" BOOLEAN NOT NULL DEFAULT false,
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Question" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "category" "public"."QuestionCategory",
    "subjectId" TEXT,
    "difficultySource" "public"."DifficultySource" NOT NULL DEFAULT 'AUTHOR',
    "difficulty" INTEGER NOT NULL,
    "stem" TEXT NOT NULL,
    "figure" JSONB,
    "options" JSONB NOT NULL,
    "answer" TEXT NOT NULL,
    "explanation" TEXT NOT NULL,
    "tags" TEXT[],
    "source" "public"."QuestionSource" NOT NULL DEFAULT 'GENERATED',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "timesServed" INTEGER NOT NULL DEFAULT 0,
    "timesCorrect" INTEGER NOT NULL DEFAULT 0,
    "dsaVariant" INTEGER,
    "dsaSection" "public"."DsaSection",
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Question_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Assessment" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "instructions" TEXT NOT NULL DEFAULT '',
    "collegeId" TEXT,
    "createdById" TEXT NOT NULL,
    "durationMinutes" INTEGER NOT NULL,
    "questionCount" INTEGER NOT NULL,
    "categoryMix" JSONB NOT NULL,
    "difficultyMix" JSONB NOT NULL,
    "subjectMix" JSONB NOT NULL DEFAULT '{}',
    "iqWeight" INTEGER NOT NULL DEFAULT 50,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "published" BOOLEAN NOT NULL DEFAULT false,
    "resultsPublished" BOOLEAN NOT NULL DEFAULT false,
    "certificateEnabled" BOOLEAN NOT NULL DEFAULT true,
    "showReview" BOOLEAN NOT NULL DEFAULT false,
    "negativeMarking" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "proctoring" JSONB NOT NULL,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "kind" "public"."AssessmentKind" NOT NULL DEFAULT 'APTITUDE',
    "perSection" INTEGER NOT NULL DEFAULT 6,
    "dsaCount" INTEGER NOT NULL DEFAULT 20,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Assessment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."AssessmentAssignment" (
    "id" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "department" TEXT NOT NULL DEFAULT '',
    "batch" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssessmentAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Attempt" (
    "id" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "candidateId" TEXT NOT NULL,
    "status" "public"."AttemptStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deadlineAt" TIMESTAMP(3) NOT NULL,
    "submittedAt" TIMESTAMP(3),
    "lastHeartbeatAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "items" JSONB NOT NULL,
    "answers" JSONB NOT NULL DEFAULT '{}',
    "currentIndex" INTEGER NOT NULL DEFAULT 0,
    "correctCount" INTEGER,
    "accuracy" DOUBLE PRECISION,
    "ability" DOUBLE PRECISION,
    "iq" INTEGER,
    "normPercentile" DOUBLE PRECISION,
    "categoryScores" JSONB,
    "subjectScores" JSONB,
    "subjectRules" JSONB,
    "combinedScore" DOUBLE PRECISION,
    "integrityScore" INTEGER NOT NULL DEFAULT 100,
    "violationCount" INTEGER NOT NULL DEFAULT 0,
    "identityPhoto" TEXT,
    "identityConfirmed" BOOLEAN NOT NULL DEFAULT false,
    "systemCheck" JSONB,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "aiProfile" TEXT,
    "aiProctorSummary" TEXT,
    "certificateCode" TEXT,
    "terminationReason" TEXT,
    "proctorPurgedAt" TIMESTAMP(3),
    "variant" INTEGER,
    "round" INTEGER NOT NULL DEFAULT 1,
    "replacedAt" TIMESTAMP(3),

    CONSTRAINT "Attempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."ProctorEvent" (
    "id" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "severity" "public"."Severity" NOT NULL,
    "message" TEXT NOT NULL,
    "snapshot" TEXT,
    "reviewStatus" "public"."ReviewStatus" NOT NULL DEFAULT 'PENDING',
    "reviewedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProctorEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."AuditLog" (
    "id" TEXT NOT NULL,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT,
    "meta" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."RateLimit" (
    "key" TEXT NOT NULL,
    "n" INTEGER NOT NULL,
    "resetAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RateLimit_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "public"."Setting" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Setting_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "public"."Subject" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "marksCorrect" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "marksWrong" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "passPercent" DOUBLE PRECISION,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Subject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."EmailLog" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "recipient" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "error" TEXT,
    "actorId" TEXT,
    "userId" TEXT,
    "collegeId" TEXT,
    "batchKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."AssessmentMember" (
    "id" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "addedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssessmentMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."CandidateProfile" (
    "userId" TEXT NOT NULL,
    "phone" TEXT,
    "summary" TEXT NOT NULL DEFAULT '',
    "links" JSONB NOT NULL DEFAULT '[]',
    "education" JSONB NOT NULL DEFAULT '[]',
    "experience" JSONB NOT NULL DEFAULT '[]',
    "skills" JSONB NOT NULL DEFAULT '[]',
    "resumeUrl" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CandidateProfile_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "public"."ResumeFile" (
    "userId" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResumeFile_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "public"."Comment" (
    "id" TEXT NOT NULL,
    "candidateId" TEXT NOT NULL,
    "authorId" TEXT,
    "attemptId" TEXT,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "editedAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Comment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."PilotRequest" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "organisation" TEXT NOT NULL,
    "orgType" "public"."OrgType" NOT NULL,
    "size" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PilotRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."CandidateVariant" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "variant" INTEGER NOT NULL,
    "source" "public"."VariantSource" NOT NULL,
    "setById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CandidateVariant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."AssessmentCandidate" (
    "id" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "addedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssessmentCandidate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."JobRole" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JobRole_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."StudentJobRole" (
    "userId" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,

    CONSTRAINT "StudentJobRole_pkey" PRIMARY KEY ("userId","roleId")
);

-- CreateTable
CREATE TABLE "public"."Drive" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "status" "public"."DriveStatus" NOT NULL DEFAULT 'DRAFT',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Drive_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."DriveCollege" (
    "driveId" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,

    CONSTRAINT "DriveCollege_pkey" PRIMARY KEY ("driveId","collegeId")
);

-- CreateTable
CREATE TABLE "public"."DriveRound" (
    "id" TEXT NOT NULL,
    "driveId" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "kind" "public"."RoundKind" NOT NULL,
    "assessmentId" TEXT,
    "shareToken" TEXT,
    "criteria" TEXT[] DEFAULT ARRAY[]::TEXT[],

    CONSTRAINT "DriveRound_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."RoundDecision" (
    "roundId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "decision" "public"."RoundDecisionKind" NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "decidedById" TEXT NOT NULL,
    "decidedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RoundDecision_pkey" PRIMARY KEY ("roundId","userId")
);

-- CreateTable
CREATE TABLE "public"."CalendarConnection" (
    "userId" TEXT NOT NULL,
    "googleEmail" TEXT NOT NULL,
    "refreshTokenEnc" TEXT NOT NULL,
    "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "CalendarConnection_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "public"."InterviewBooking" (
    "id" TEXT NOT NULL,
    "roundId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "interviewerId" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "minutes" INTEGER NOT NULL,
    "status" "public"."BookingStatus" NOT NULL DEFAULT 'BOOKED',
    "eventId" TEXT,
    "meetUrl" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InterviewBooking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Scorecard" (
    "bookingId" TEXT NOT NULL,
    "ratings" JSONB NOT NULL,
    "recommendation" "public"."Recommendation" NOT NULL,
    "notes" TEXT NOT NULL DEFAULT '',
    "authorId" TEXT,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Scorecard_pkey" PRIMARY KEY ("bookingId")
);

-- CreateTable
CREATE TABLE "public"."Retest" (
    "id" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "openUntil" TIMESTAMP(3) NOT NULL,
    "grantedById" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Retest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "College_code_key" ON "public"."College"("code");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "public"."User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "User_loginId_key" ON "public"."User"("loginId");

-- CreateIndex
CREATE INDEX "User_role_collegeId_idx" ON "public"."User"("role", "collegeId");

-- CreateIndex
CREATE INDEX "User_collegeId_department_batch_idx" ON "public"."User"("collegeId", "department", "batch");

-- CreateIndex
CREATE INDEX "User_collegeId_rollNumber_idx" ON "public"."User"("collegeId", "rollNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Question_code_key" ON "public"."Question"("code");

-- CreateIndex
CREATE INDEX "Question_category_difficulty_active_idx" ON "public"."Question"("category", "difficulty", "active");

-- CreateIndex
CREATE INDEX "Question_subjectId_difficulty_active_idx" ON "public"."Question"("subjectId", "difficulty", "active");

-- CreateIndex
CREATE INDEX "Question_dsaVariant_dsaSection_active_idx" ON "public"."Question"("dsaVariant", "dsaSection", "active");

-- CreateIndex
CREATE INDEX "Assessment_startsAt_endsAt_idx" ON "public"."Assessment"("startsAt", "endsAt");

-- CreateIndex
CREATE INDEX "AssessmentAssignment_collegeId_idx" ON "public"."AssessmentAssignment"("collegeId");

-- CreateIndex
CREATE UNIQUE INDEX "AssessmentAssignment_assessmentId_collegeId_department_batc_key" ON "public"."AssessmentAssignment"("assessmentId", "collegeId", "department", "batch");

-- CreateIndex
CREATE UNIQUE INDEX "Attempt_certificateCode_key" ON "public"."Attempt"("certificateCode");

-- CreateIndex
CREATE INDEX "Attempt_assessmentId_replacedAt_idx" ON "public"."Attempt"("assessmentId", "replacedAt");

-- CreateIndex
CREATE INDEX "Attempt_status_assessmentId_idx" ON "public"."Attempt"("status", "assessmentId");

-- CreateIndex
CREATE INDEX "Attempt_assessmentId_combinedScore_idx" ON "public"."Attempt"("assessmentId", "combinedScore");

-- CreateIndex
CREATE UNIQUE INDEX "Attempt_assessmentId_candidateId_round_key" ON "public"."Attempt"("assessmentId", "candidateId", "round");

-- CreateIndex
CREATE INDEX "ProctorEvent_attemptId_createdAt_idx" ON "public"."ProctorEvent"("attemptId", "createdAt");

-- CreateIndex
CREATE INDEX "ProctorEvent_severity_reviewStatus_idx" ON "public"."ProctorEvent"("severity", "reviewStatus");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "public"."AuditLog"("createdAt");

-- CreateIndex
CREATE INDEX "RateLimit_resetAt_idx" ON "public"."RateLimit"("resetAt");

-- CreateIndex
CREATE UNIQUE INDEX "Subject_name_key" ON "public"."Subject"("name");

-- CreateIndex
CREATE INDEX "EmailLog_batchKey_idx" ON "public"."EmailLog"("batchKey");

-- CreateIndex
CREATE INDEX "AssessmentMember_userId_idx" ON "public"."AssessmentMember"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "AssessmentMember_assessmentId_userId_key" ON "public"."AssessmentMember"("assessmentId", "userId");

-- CreateIndex
CREATE INDEX "Comment_candidateId_createdAt_idx" ON "public"."Comment"("candidateId", "createdAt");

-- CreateIndex
CREATE INDEX "Comment_attemptId_idx" ON "public"."Comment"("attemptId");

-- CreateIndex
CREATE INDEX "PilotRequest_createdAt_idx" ON "public"."PilotRequest"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CandidateVariant_userId_key" ON "public"."CandidateVariant"("userId");

-- CreateIndex
CREATE INDEX "CandidateVariant_variant_idx" ON "public"."CandidateVariant"("variant");

-- CreateIndex
CREATE INDEX "AssessmentCandidate_userId_idx" ON "public"."AssessmentCandidate"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "AssessmentCandidate_assessmentId_userId_key" ON "public"."AssessmentCandidate"("assessmentId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "JobRole_name_key" ON "public"."JobRole"("name");

-- CreateIndex
CREATE INDEX "StudentJobRole_roleId_idx" ON "public"."StudentJobRole"("roleId");

-- CreateIndex
CREATE INDEX "DriveCollege_collegeId_idx" ON "public"."DriveCollege"("collegeId");

-- CreateIndex
CREATE UNIQUE INDEX "DriveRound_shareToken_key" ON "public"."DriveRound"("shareToken");

-- CreateIndex
CREATE INDEX "DriveRound_assessmentId_idx" ON "public"."DriveRound"("assessmentId");

-- CreateIndex
CREATE UNIQUE INDEX "DriveRound_driveId_order_key" ON "public"."DriveRound"("driveId", "order");

-- CreateIndex
CREATE UNIQUE INDEX "DriveRound_driveId_assessmentId_key" ON "public"."DriveRound"("driveId", "assessmentId");

-- CreateIndex
CREATE INDEX "RoundDecision_userId_idx" ON "public"."RoundDecision"("userId");

-- CreateIndex
CREATE INDEX "InterviewBooking_interviewerId_startsAt_idx" ON "public"."InterviewBooking"("interviewerId", "startsAt");

-- CreateIndex
CREATE INDEX "InterviewBooking_studentId_idx" ON "public"."InterviewBooking"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "InterviewBooking_roundId_studentId_key" ON "public"."InterviewBooking"("roundId", "studentId");

-- CreateIndex
CREATE INDEX "Retest_userId_idx" ON "public"."Retest"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Retest_assessmentId_userId_key" ON "public"."Retest"("assessmentId", "userId");

-- AddForeignKey
ALTER TABLE "public"."User" ADD CONSTRAINT "User_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "public"."College"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Question" ADD CONSTRAINT "Question_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "public"."Subject"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Assessment" ADD CONSTRAINT "Assessment_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "public"."College"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Assessment" ADD CONSTRAINT "Assessment_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."AssessmentAssignment" ADD CONSTRAINT "AssessmentAssignment_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "public"."Assessment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."AssessmentAssignment" ADD CONSTRAINT "AssessmentAssignment_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "public"."College"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Attempt" ADD CONSTRAINT "Attempt_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "public"."Assessment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Attempt" ADD CONSTRAINT "Attempt_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ProctorEvent" ADD CONSTRAINT "ProctorEvent_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "public"."Attempt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ProctorEvent" ADD CONSTRAINT "ProctorEvent_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "public"."User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."AssessmentMember" ADD CONSTRAINT "AssessmentMember_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "public"."Assessment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."AssessmentMember" ADD CONSTRAINT "AssessmentMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."CandidateProfile" ADD CONSTRAINT "CandidateProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ResumeFile" ADD CONSTRAINT "ResumeFile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Comment" ADD CONSTRAINT "Comment_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Comment" ADD CONSTRAINT "Comment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "public"."User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Comment" ADD CONSTRAINT "Comment_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "public"."Attempt"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."CandidateVariant" ADD CONSTRAINT "CandidateVariant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."AssessmentCandidate" ADD CONSTRAINT "AssessmentCandidate_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "public"."Assessment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."AssessmentCandidate" ADD CONSTRAINT "AssessmentCandidate_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."StudentJobRole" ADD CONSTRAINT "StudentJobRole_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."StudentJobRole" ADD CONSTRAINT "StudentJobRole_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "public"."JobRole"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Drive" ADD CONSTRAINT "Drive_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "public"."JobRole"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."DriveCollege" ADD CONSTRAINT "DriveCollege_driveId_fkey" FOREIGN KEY ("driveId") REFERENCES "public"."Drive"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."DriveCollege" ADD CONSTRAINT "DriveCollege_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "public"."College"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."DriveRound" ADD CONSTRAINT "DriveRound_driveId_fkey" FOREIGN KEY ("driveId") REFERENCES "public"."Drive"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."DriveRound" ADD CONSTRAINT "DriveRound_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "public"."Assessment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."RoundDecision" ADD CONSTRAINT "RoundDecision_roundId_fkey" FOREIGN KEY ("roundId") REFERENCES "public"."DriveRound"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."RoundDecision" ADD CONSTRAINT "RoundDecision_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."CalendarConnection" ADD CONSTRAINT "CalendarConnection_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."InterviewBooking" ADD CONSTRAINT "InterviewBooking_roundId_fkey" FOREIGN KEY ("roundId") REFERENCES "public"."DriveRound"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."InterviewBooking" ADD CONSTRAINT "InterviewBooking_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."InterviewBooking" ADD CONSTRAINT "InterviewBooking_interviewerId_fkey" FOREIGN KEY ("interviewerId") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Scorecard" ADD CONSTRAINT "Scorecard_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "public"."InterviewBooking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Scorecard" ADD CONSTRAINT "Scorecard_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "public"."User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Retest" ADD CONSTRAINT "Retest_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "public"."Assessment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Retest" ADD CONSTRAINT "Retest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

