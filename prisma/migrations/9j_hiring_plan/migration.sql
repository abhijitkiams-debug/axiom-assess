-- Release 21: the hiring plan (specs/features/hiring-plan, DESIGN section 2). Two new tables, locked like the rest (3_lock), and new columns that are
-- empty for every old record, which means "as today": HR decides, nobody is paused (and scripts/numbers.sql sees no change). Runs after 9i_org_chart.
-- Way back: redeploy release 20, which never reads them; people already moved stay moved. undo.sql takes them away.

-- The links and columns briefly stop reads and writes of these tables. Waiting for that is limited to 5 seconds; after it nothing waits.
SET LOCAL statement_timeout = '5s';
LOCK TABLE "JobRole", "Assessment", "Drive", "DriveRound", "RoundDecision", "InterviewBooking", "Application" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

-- A job role's rounds. An opening copies them when it is made, so changing these changes no opening.
CREATE TABLE "PlanRound" (
    "id" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "kind" "RoundKind" NOT NULL,
    "assessmentId" TEXT,
    "criteria" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "mark" INTEGER,
    "minutes" INTEGER,
    "interviewerIds" TEXT[],
    "proof" BOOLEAN,
    "days" INTEGER,
    "moves" TEXT, -- 'PLAN': people move on by themselves; empty: HR decides
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "PlanRound_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PlanRound_mark_check" CHECK ("mark" BETWEEN 0 AND 200),
    CONSTRAINT "PlanRound_minutes_check" CHECK ("minutes" BETWEEN 5 AND 480),
    CONSTRAINT "PlanRound_days_check" CHECK ("days" BETWEEN 1 AND 60),
    CONSTRAINT "PlanRound_moves_check" CHECK ("moves" = 'PLAN'),
    CONSTRAINT "PlanRound_moves_mark_check" CHECK ("moves" IS NULL OR"kind" = 'INTERVIEW' OR "mark" IS NOT NULL),
    CONSTRAINT "PlanRound_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "JobRole"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PlanRound_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "PlanRound_roleId_order_key" ON "PlanRound"("roleId", "order");
CREATE INDEX "PlanRound_assessmentId_idx" ON "PlanRound"("assessmentId");

ALTER TABLE "DriveRound" ADD COLUMN "mark" INTEGER,
    ADD COLUMN "minutes" INTEGER,
    ADD COLUMN "interviewerIds" TEXT[],
    ADD COLUMN "proof" BOOLEAN,
    ADD COLUMN "days" INTEGER,
    ADD COLUMN "moves" TEXT,
    ADD CONSTRAINT "DriveRound_mark_check" CHECK ("mark" BETWEEN 0 AND 200),
    ADD CONSTRAINT "DriveRound_minutes_check" CHECK ("minutes" BETWEEN 5 AND 480),
    ADD CONSTRAINT "DriveRound_days_check" CHECK ("days" BETWEEN 1 AND 60),
    ADD CONSTRAINT "DriveRound_moves_check" CHECK ("moves" = 'PLAN'),
    ADD CONSTRAINT "DriveRound_moves_mark_check" CHECK ("moves" IS NULL OR "kind" = 'INTERVIEW' OR "mark" IS NOT NULL);

-- What the plan went by when it moved someone. Empty when a person decided.
ALTER TABLE "RoundDecision" ADD COLUMN "rule" JSONB;

ALTER TABLE "Drive" ADD COLUMN "movesPausedAt" TIMESTAMP(3);
ALTER TABLE "Application" ADD COLUMN "movesPausedAt" TIMESTAMP(3),
    ADD COLUMN "keepText" TEXT,
    ADD COLUMN "keepAt" TIMESTAMP(3),
    ADD COLUMN "linkById" TEXT,
    ADD CONSTRAINT "Application_keep_check" CHECK (("keepAt" IS NULL) = ("keepText" IS NULL));

-- A link HR made may never set a password; the log knows which those are.
UPDATE "Application" a SET "linkById" = COALESCE(l."actorId", 'unknown') FROM "AuditLog" l WHERE l."action" = 'application.link' AND l."entityId" = a."id";

-- The picture that shows an interview was held, sealed. A table of its own, so that no list of interviews loads it.
CREATE TABLE "InterviewProof" (
    "bookingId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "InterviewProof_pkey" PRIMARY KEY ("bookingId"),
    CONSTRAINT "InterviewProof_type_check" CHECK ("type" = 'jpg'),
    CONSTRAINT "InterviewProof_size_check" CHECK ("size" BETWEEN 1 AND 1048576),
    CONSTRAINT "InterviewProof_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "InterviewBooking"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Each person's trail is read from the log by what it is about.
CREATE INDEX "AuditLog_entityId_createdAt_idx" ON "AuditLog"("entityId", "createdAt");

-- The lock and the link checks, exactly as 3_lock gives every other table.
ALTER TABLE "PlanRound" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "InterviewProof" ENABLE ROW LEVEL SECURITY;
CREATE POLICY company ON "PlanRound" USING ("companyId" = app_company()) WITH CHECK ("companyId" = app_company());
CREATE POLICY company ON "InterviewProof" USING ("companyId" = app_company()) WITH CHECK ("companyId" = app_company());
GRANT SELECT, INSERT, UPDATE, DELETE ON "PlanRound", "InterviewProof" TO axiom_app;
CREATE TRIGGER "company_link_roleId" BEFORE INSERT OR UPDATE OF "roleId" ON "PlanRound" FOR EACH ROW EXECUTE FUNCTION app_check_link('roleId', 'JobRole', 'id');
CREATE TRIGGER "company_link_assessmentId" BEFORE INSERT OR UPDATE OF "assessmentId" ON "PlanRound" FOR EACH ROW EXECUTE FUNCTION app_check_link('assessmentId', 'Assessment', 'id');
CREATE TRIGGER "company_link_bookingId" BEFORE INSERT OR UPDATE OF "bookingId" ON "InterviewProof" FOR EACH ROW EXECUTE FUNCTION app_check_link('bookingId', 'InterviewBooking', 'id');

-- Recorded in the same transaction as the change, so "unfinished" always means "nothing was applied" (scripts/migrate.mjs).
DO $$ BEGIN
  IF to_regclass('"_prisma_migrations"') IS NOT NULL THEN
    UPDATE "_prisma_migrations" SET "finished_at" = now(), "applied_steps_count" = 1
    WHERE "migration_name" = '9j_hiring_plan' AND "finished_at" IS NULL AND "rolled_back_at" IS NULL;
  END IF;
END $$;
