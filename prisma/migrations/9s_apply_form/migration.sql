-- Release 35: anyone applies, or leaves a profile, without a sign-in (specs/features/apply-page, DESIGN section 1). One new table, locked like the rest (3_lock),
-- and columns on "Opening", "Application" and "Prospect", all empty. No value of today changes (scripts/numbers.sql shows "Opening" as changed: an empty list of skills counts there). Runs after 9r_prospects.
-- Way back: redeploy the release before, which doesn't know any of it. undo.sql takes it away.

-- Adding the columns briefly stops writes to these tables. Waiting for that is limited to 5 seconds; after it nothing waits.
SET LOCAL statement_timeout = '5s';
LOCK TABLE "Opening", "Application", "Prospect" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

-- What HR says about a job, each or none of it.
ALTER TABLE "Opening"
    ADD COLUMN "takes" TEXT, -- FRESHER | EXPERIENCED; empty: both
    ADD COLUMN "yearsFrom" INTEGER,
    ADD COLUMN "yearsTo" INTEGER,
    ADD COLUMN "workMode" TEXT, -- OFFICE | HYBRID | REMOTE
    ADD COLUMN "skills" TEXT[] NOT NULL DEFAULT '{}',
    ADD COLUMN "education" TEXT,
    ADD COLUMN "payShown" TEXT, -- as HR typed it, for everyone to see
    ADD CONSTRAINT "Opening_takes_check" CHECK ("takes" IN ('FRESHER', 'EXPERIENCED')),
    ADD CONSTRAINT "Opening_years_check" CHECK ("yearsFrom" BETWEEN 0 AND 60 AND "yearsTo" BETWEEN 0 AND 60 AND "yearsFrom" <= "yearsTo"),
    ADD CONSTRAINT "Opening_workMode_check" CHECK ("workMode" IN ('OFFICE', 'HYBRID', 'REMOTE'));

-- What somebody told about themselves: one document each (ADR-018), checked in src/lib/candidates/form.ts.
ALTER TABLE "Application"
    ADD COLUMN "kind" TEXT, -- FRESHER | EXPERIENCED; empty: not asked
    ADD COLUMN "profile" JSONB,
    ADD COLUMN "answers" JSONB, -- each with its question's words, as they saw them
    ADD COLUMN "expectedPay" TEXT, -- sealed
    ADD CONSTRAINT "Application_kind_check" CHECK ("kind" IN ('FRESHER', 'EXPERIENCED'));
ALTER TABLE "Prospect"
    ADD COLUMN "kind" TEXT,
    ADD COLUMN "profile" JSONB,
    ADD COLUMN "answers" JSONB,
    ADD COLUMN "expectedPay" TEXT, -- sealed
    ADD COLUMN "statusHash" TEXT, -- of their private link; the link itself is kept nowhere
    ADD CONSTRAINT "Prospect_kind_check" CHECK ("kind" IN ('FRESHER', 'EXPERIENCED'));
CREATE UNIQUE INDEX "Prospect_statusHash_key" ON "Prospect"("statusHash");

-- The company's form: a ready-made field that differs from how it starts, or a question of its own. With a job, for that job only.
CREATE TABLE "FormField" (
    "id" TEXT NOT NULL,
    "openingId" TEXT,
    "key" TEXT NOT NULL, -- a ready-made field, or a question's own
    "rule" TEXT NOT NULL, -- REQUIRED | OPTIONAL | OFF
    "words" TEXT, -- empty: a ready-made field, or a job's change to a question of the company
    "hint" TEXT,
    "kind" TEXT, -- Kind in src/lib/candidates/form.ts
    "choices" TEXT[] NOT NULL DEFAULT '{}',
    "asks" TEXT, -- FRESHER | EXPERIENCED; empty: both
    "place" INTEGER NOT NULL DEFAULT 0,
    "retiredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "FormField_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "FormField_openingId_fkey" FOREIGN KEY ("openingId") REFERENCES "Opening"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "FormField_rule_check" CHECK ("rule" IN ('REQUIRED', 'OPTIONAL', 'OFF')),
    CONSTRAINT "FormField_asks_check" CHECK ("asks" IN ('FRESHER', 'EXPERIENCED')),
    CONSTRAINT "FormField_question_check" CHECK (("words" IS NULL) = ("kind" IS NULL))
);
CREATE UNIQUE INDEX "FormField_companyId_openingId_key_key" ON "FormField"("companyId", "openingId", "key") NULLS NOT DISTINCT;
CREATE INDEX "FormField_openingId_idx" ON "FormField"("openingId");

-- The lock and the link check, exactly as 3_lock gives every other table.
ALTER TABLE "FormField" ENABLE ROW LEVEL SECURITY;
CREATE POLICY company ON "FormField" USING ("companyId" = app_company()) WITH CHECK ("companyId" = app_company());
GRANT SELECT, INSERT, UPDATE, DELETE ON "FormField" TO axiom_app;
CREATE TRIGGER "company_link_openingId" BEFORE INSERT OR UPDATE OF "openingId" ON "FormField" FOR EACH ROW EXECUTE FUNCTION app_check_link('openingId', 'Opening', 'id');

-- Recorded in the same transaction as the change, so "unfinished" always means "nothing was applied" (scripts/migrate.mjs).
DO $$ BEGIN
  IF to_regclass('"_prisma_migrations"') IS NOT NULL THEN
    UPDATE "_prisma_migrations" SET "finished_at" = now(), "applied_steps_count" = 1
    WHERE "migration_name" = '9s_apply_form' AND "finished_at" IS NULL AND "rolled_back_at" IS NULL;
  END IF;
END $$;
