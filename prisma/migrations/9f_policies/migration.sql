-- Release 16: policies and letters (specs/features/run-the-day, DESIGN sections 2 to 4). Five new tables, locked like the rest (3_lock); a purpose
-- "on request" for letter templates and employees' letters, and a number for each letter. Runs after 9e_rosters. Way back: undo.sql.
-- Release 15 keeps working on it, but knows nothing of policies. Before going back, retire the templates for letters on request.
-- A "company policy" is a text people read and accept. "LeavePolicy" is something else: the rules about leave.

-- The links briefly stop writes to these tables. Waiting for that is limited to 5 seconds; after it nothing waits.
SET LOCAL statement_timeout = '5s';
LOCK TABLE "Employee", "EmploymentPeriod" IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE "LetterTemplate", "EmployeeFile", "PeopleGroup", "OrgItem" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

-- "askable": people may ask for this letter themselves.
ALTER TABLE "LetterTemplate" ADD COLUMN "askable" BOOLEAN NOT NULL DEFAULT false,
  DROP CONSTRAINT "LetterTemplate_purpose_check",
  ADD CONSTRAINT "LetterTemplate_purpose_check" CHECK ("purpose" IN ('OFFER', 'CONFIRMATION', 'LEAVING', 'GENERAL')),
  ADD CONSTRAINT "LetterTemplate_askable_check" CHECK (NOT "askable" OR "purpose" = 'GENERAL');

-- "number": year and count, such as 2026-00042. "madeFrom": a fingerprint of the record a template was filled in from, so that a letter isn't
-- released once the record says something else. Letters made before this release have neither.
ALTER TABLE "EmployeeFile" ADD COLUMN "number" TEXT, ADD COLUMN "madeFrom" TEXT,
  DROP CONSTRAINT "EmployeeFile_purpose_check",
  ADD CONSTRAINT "EmployeeFile_purpose_check" CHECK ("purpose" IN ('CONFIRMATION', 'LEAVING', 'GENERAL') AND ("purpose" = 'LEAVING') = ("exitId" IS NOT NULL));
CREATE UNIQUE INDEX "EmployeeFile_companyId_number_key" ON "EmployeeFile"("companyId", "number");

-- What held before, each entry with the day it ended ("until"): so that someone a change brings in has the days of a policy from then, and nobody
-- else has new ones. Empty: no change since this release.
ALTER TABLE "PeopleGroup" ADD COLUMN "past" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "OrgItem" ADD COLUMN "past" JSONB NOT NULL DEFAULT '[]';

-- The last number given in a year. A letter that is thrown away leaves a gap: its number is never given again.
CREATE TABLE "LetterCount" (
    "year" INTEGER NOT NULL,
    "last" INTEGER NOT NULL,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "LetterCount_pkey" PRIMARY KEY ("companyId", "year")
);

-- For a group, or for everyone when it names none. "past": as above. Retired: nobody is asked any more, and what was accepted stays.
CREATE TABLE "CompanyPolicy" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "groupId" TEXT,
    "retired" BOOLEAN NOT NULL DEFAULT false,
    "past" JSONB NOT NULL DEFAULT '[]',
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "CompanyPolicy_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CompanyPolicy_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "PeopleGroup"("id") ON DELETE NO ACTION ON UPDATE CASCADE
);

-- "body" is its text, or the words read out of the uploaded PDF, for search. "data" is that PDF, sealed (ADR-008).
-- "again": who accepted an earlier version has to accept this one too.
CREATE TABLE "PolicyVersion" (
    "id" TEXT NOT NULL,
    "policyId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "body" TEXT NOT NULL,
    "fileName" TEXT,
    "size" INTEGER,
    "data" BYTEA,
    "sha256" TEXT NOT NULL,
    "startsOn" DATE NOT NULL,
    "mustAccept" BOOLEAN NOT NULL DEFAULT true,
    "days" INTEGER NOT NULL DEFAULT 14,
    "again" BOOLEAN NOT NULL DEFAULT true,
    "reviewOn" DATE,
    "publishedAt" TIMESTAMP(3),
    "publishedById" TEXT,
    "createdById" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "PolicyVersion_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PolicyVersion_holds_check" CHECK (("data" IS NULL) = ("fileName" IS NULL) AND ("data" IS NULL) = ("size" IS NULL) AND ("data" IS NOT NULL OR "body" <> '')),
    CONSTRAINT "PolicyVersion_days_check" CHECK ("days" BETWEEN 1 AND 365),
    CONSTRAINT "PolicyVersion_published_check" CHECK (("publishedAt" IS NULL) = ("publishedById" IS NULL)),
    CONSTRAINT "PolicyVersion_policyId_fkey" FOREIGN KEY ("policyId") REFERENCES "CompanyPolicy"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- One for each version and time someone works here. "sha256" repeats what they accepted. On paper: the signed copy, sealed, and who recorded it.
CREATE TABLE "PolicyAcceptance" (
    "id" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "periodId" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "acceptedOn" DATE NOT NULL,
    "way" TEXT NOT NULL,
    "recordedById" TEXT,
    "fileName" TEXT,
    "fileType" TEXT,
    "data" BYTEA,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "PolicyAcceptance_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PolicyAcceptance_way_check" CHECK ("way" IN ('SIGNED_IN', 'PAPER')),
    CONSTRAINT "PolicyAcceptance_paper_check" CHECK (("way" = 'PAPER') = ("recordedById" IS NOT NULL) AND ("way" = 'PAPER') = ("data" IS NOT NULL)
      AND ("data" IS NULL) = ("fileName" IS NULL) AND ("data" IS NULL) = ("fileType" IS NULL)),
    CONSTRAINT "PolicyAcceptance_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "PolicyVersion"("id") ON DELETE NO ACTION ON UPDATE CASCADE,
    CONSTRAINT "PolicyAcceptance_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PolicyAcceptance_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "EmploymentPeriod"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Someone asks for a letter. "fileId" is the one HR made for it; releasing that one makes the request DONE.
CREATE TABLE "LetterRequest" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "forWhom" TEXT,
    "state" TEXT NOT NULL DEFAULT 'WAITING',
    "fileId" TEXT,
    "answeredById" TEXT,
    "answeredAt" TIMESTAMP(3),
    "answer" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "LetterRequest_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "LetterRequest_state_check" CHECK ("state" IN ('WAITING', 'DONE', 'DECLINED', 'CANCELLED')),
    CONSTRAINT "LetterRequest_answer_check" CHECK (("state" IN ('DONE', 'DECLINED')) = ("answeredById" IS NOT NULL AND "answeredAt" IS NOT NULL) AND ("state" <> 'DECLINED' OR "answer" IS NOT NULL)),
    CONSTRAINT "LetterRequest_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "LetterRequest_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "LetterTemplate"("id") ON DELETE NO ACTION ON UPDATE CASCADE,
    CONSTRAINT "LetterRequest_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "EmployeeFile"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- Encrypted bytes do not get smaller, so Postgres need not try.
ALTER TABLE "PolicyVersion" ALTER COLUMN "data" SET STORAGE EXTERNAL;
ALTER TABLE "PolicyAcceptance" ALTER COLUMN "data" SET STORAGE EXTERNAL;

CREATE UNIQUE INDEX "CompanyPolicy_companyId_name_key" ON "CompanyPolicy"("companyId", "name");
CREATE INDEX "CompanyPolicy_groupId_idx" ON "CompanyPolicy"("groupId");
CREATE UNIQUE INDEX "PolicyVersion_policyId_number_key" ON "PolicyVersion"("policyId", "number");
CREATE UNIQUE INDEX "PolicyVersion_one_draft" ON "PolicyVersion"("policyId") WHERE "publishedAt" IS NULL;
CREATE UNIQUE INDEX "PolicyAcceptance_versionId_periodId_key" ON "PolicyAcceptance"("versionId", "periodId");
CREATE INDEX "PolicyAcceptance_employeeId_idx" ON "PolicyAcceptance"("employeeId");
CREATE INDEX "PolicyAcceptance_periodId_idx" ON "PolicyAcceptance"("periodId");
CREATE UNIQUE INDEX "LetterRequest_one_waiting" ON "LetterRequest"("employeeId", "templateId") WHERE "state" = 'WAITING';
CREATE INDEX "LetterRequest_employeeId_idx" ON "LetterRequest"("employeeId");
CREATE INDEX "LetterRequest_state_idx" ON "LetterRequest"("state");
CREATE INDEX "LetterRequest_templateId_idx" ON "LetterRequest"("templateId");
CREATE INDEX "LetterRequest_fileId_idx" ON "LetterRequest"("fileId");

-- The lock and the link checks, exactly as 3_lock gives every other table.
DO $$
DECLARE
  r RECORD;
  added TEXT[] := ARRAY['LetterCount', 'CompanyPolicy', 'PolicyVersion', 'PolicyAcceptance', 'LetterRequest'];
  t TEXT;
BEGIN
  FOREACH t IN ARRAY added LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY company ON %I USING ("companyId" = app_company()) WITH CHECK ("companyId" = app_company())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO axiom_app', t);
  END LOOP;
  FOR r IN
    SELECT ch.relname AS child, a.attname AS col, p.relname AS parent, k.attname AS key FROM pg_constraint c
    JOIN pg_class ch ON ch.oid = c.conrelid JOIN pg_class p ON p.oid = c.confrelid
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    JOIN pg_attribute k ON k.attrelid = c.confrelid AND k.attnum = c.confkey[1]
    WHERE c.contype = 'f' AND c.connamespace = current_schema()::regnamespace AND ch.relname = ANY (added)
  LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE OF %I ON %I FOR EACH ROW EXECUTE FUNCTION app_check_link(%L, %L, %L)',
      'company_link_' || r.col, r.col, r.child, r.col, r.parent, r.key);
  END LOOP;
END $$;

-- What was published stays as it was read (D2). A new text is a new version.
CREATE FUNCTION policy_keep_version() RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF OLD."publishedAt" IS NOT NULL THEN
    RAISE EXCEPTION 'a published policy cannot be changed' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER policy_keep_version BEFORE UPDATE OR DELETE ON "PolicyVersion" FOR EACH ROW EXECUTE FUNCTION policy_keep_version();

-- An acceptance is of a published text, by someone in a time they work here, and is never edited. It goes only with its person.
-- Runs after the company_link_ triggers (they fire by name).
CREATE FUNCTION policy_keep_acceptance() RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'an acceptance cannot be changed' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'DELETE' THEN
    IF EXISTS (SELECT 1 FROM "Employee" WHERE "id" = OLD."employeeId") THEN
      RAISE EXCEPTION 'an acceptance cannot be deleted' USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM "PolicyVersion" WHERE "id" = NEW."versionId" AND "publishedAt" IS NOT NULL AND "sha256" = NEW."sha256") THEN
    RAISE EXCEPTION 'this is not the published text' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM "EmploymentPeriod" WHERE "id" = NEW."periodId" AND "employeeId" = NEW."employeeId") THEN
    RAISE EXCEPTION 'this is not their time here' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER policy_keep_acceptance BEFORE INSERT OR UPDATE OR DELETE ON "PolicyAcceptance" FOR EACH ROW EXECUTE FUNCTION policy_keep_acceptance();

-- Recorded in the same transaction as the change, so "unfinished" always means "nothing was applied" (scripts/migrate.mjs).
DO $$ BEGIN
  IF to_regclass('"_prisma_migrations"') IS NOT NULL THEN
    UPDATE "_prisma_migrations" SET "finished_at" = now(), "applied_steps_count" = 1
    WHERE "migration_name" = '9f_policies' AND "finished_at" IS NULL AND "rolled_back_at" IS NULL;
  END IF;
END $$;
