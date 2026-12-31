-- Release 24: mandates and their people (specs/features/field-hiring, DESIGN section 4). Four new tables, locked like the rest (3_lock), one more role and
-- one index. No row of today changes (scripts/numbers.sql sees no change). Runs after 9k_interview_times.
-- Way back: before-release-22.sql, then redeploy release 22, which doesn't know the role. undo.sql takes the tables away.

-- The links briefly stop writes to these tables. Waiting for that is limited to 5 seconds; after it nothing waits.
SET LOCAL statement_timeout = '5s';
LOCK TABLE "User", "ImportBatch", "Opening", "Application" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

-- Nothing below may name it: a value is only known once its transaction is over.
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'RECRUITER';

-- HR's lists. Taken off, never deleted while something names them.
CREATE TABLE "FieldItem" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "parentId" TEXT, -- a city's state
    "retiredOn" DATE,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "FieldItem_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "FieldItem_kind_check" CHECK ("kind" IN ('STATE', 'CITY', 'LENDER', 'AGENCY')),
    CONSTRAINT "FieldItem_parent_check" CHECK (("kind" = 'CITY') = ("parentId" IS NOT NULL)),
    CONSTRAINT "FieldItem_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "FieldItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "FieldItem_name_key" ON "FieldItem"("companyId", "kind", COALESCE("parentId", ''), lower("name"));
CREATE INDEX "FieldItem_parentId_idx" ON "FieldItem"("parentId");

-- What a lender asked for. Its places, its state and its rounds are those of its opening.
CREATE TABLE "Mandate" (
    "id" TEXT NOT NULL,
    "number" INTEGER NOT NULL, -- read as M-00042
    "openingId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "cityId" TEXT NOT NULL,
    "lenderId" TEXT NOT NULL,
    "assigneeId" TEXT,
    "openOn" DATE NOT NULL,
    "targetOn" DATE NOT NULL,
    "priority" TEXT NOT NULL DEFAULT 'NORMAL',
    "holds" JSONB NOT NULL DEFAULT '[]', -- [{ "from", "to": the day it was lifted, or null }]
    "cancelWhy" TEXT,
    "importId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "Mandate_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Mandate_kind_check" CHECK ("kind" IN ('FIELD', 'CALLING')),
    CONSTRAINT "Mandate_priority_check" CHECK ("priority" IN ('HIGH', 'NORMAL', 'LOW')),
    CONSTRAINT "Mandate_openingId_fkey" FOREIGN KEY ("openingId") REFERENCES "Opening"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Mandate_cityId_fkey" FOREIGN KEY ("cityId") REFERENCES "FieldItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Mandate_lenderId_fkey" FOREIGN KEY ("lenderId") REFERENCES "FieldItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Mandate_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Mandate_importId_fkey" FOREIGN KEY ("importId") REFERENCES "ImportBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "Mandate_openingId_key" ON "Mandate"("openingId");
CREATE UNIQUE INDEX "Mandate_companyId_number_key" ON "Mandate"("companyId", "number");
CREATE INDEX "Mandate_cityId_idx" ON "Mandate"("cityId");
CREATE INDEX "Mandate_lenderId_idx" ON "Mandate"("lenderId");
CREATE INDEX "Mandate_assigneeId_idx" ON "Mandate"("assigneeId");
CREATE INDEX "Mandate_importId_idx" ON "Mandate"("importId");

-- What field hiring asks about someone, beside their name, phone and email.
CREATE TABLE "FieldDetail" (
    "applicationId" TEXT NOT NULL,
    "stateId" TEXT,
    "city" TEXT,
    "birthDate" DATE,
    "education" TEXT,
    "dra" TEXT,
    "draNumber" TEXT,
    "monthsAll" INTEGER,
    "monthsCollections" INTEGER,
    "lastOrg" TEXT,
    "lastOrgType" TEXT,
    "experience" TEXT,
    "salary" TEXT, -- last drawn; sealed for "field-salary:<applicationId>" (ADR-008)
    "broughtById" TEXT,
    "agencyId" TEXT,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "FieldDetail_pkey" PRIMARY KEY ("applicationId"),
    CONSTRAINT "FieldDetail_months_check" CHECK ("monthsAll" BETWEEN 0 AND 720 AND "monthsCollections" BETWEEN 0 AND 720),
    CONSTRAINT "FieldDetail_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "FieldDetail_stateId_fkey" FOREIGN KEY ("stateId") REFERENCES "FieldItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "FieldDetail_broughtById_fkey" FOREIGN KEY ("broughtById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "FieldDetail_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "FieldItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "FieldDetail_stateId_idx" ON "FieldDetail"("stateId");
CREATE INDEX "FieldDetail_broughtById_idx" ON "FieldDetail"("broughtById");
CREATE INDEX "FieldDetail_agencyId_idx" ON "FieldDetail"("agencyId");

-- One rule, for one person, until one day. Nobody answers their own.
CREATE TABLE "FieldException" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "rule" TEXT NOT NULL, -- such as TIME:SOURCING or FIELD:birthDate, see src/lib/field/exceptions.ts
    "why" TEXT NOT NULL,
    "askedById" TEXT NOT NULL,
    "askedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answeredById" TEXT,
    "answeredAt" TIMESTAMP(3),
    "yes" BOOLEAN,
    "until" DATE,
    "answer" TEXT,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "FieldException_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "FieldException_own_check" CHECK ("answeredById" <> "askedById"),
    CONSTRAINT "FieldException_answer_check" CHECK (("answeredAt" IS NULL) = ("yes" IS NULL) AND ("answeredAt" IS NULL) = ("answeredById" IS NULL) AND COALESCE("yes", false) = ("until" IS NOT NULL)),
    CONSTRAINT "FieldException_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "FieldException_applicationId_idx" ON "FieldException"("applicationId");
CREATE UNIQUE INDEX "FieldException_open_key" ON "FieldException"("applicationId", "rule") WHERE "answeredAt" IS NULL;

-- The same phone, however it is typed (phoneOf in src/lib/openings/applicants.ts).
CREATE INDEX "Application_phone_idx" ON "Application"((NULLIF(right(regexp_replace("phone", '[^0-9]', '', 'g'), 10), '')));

-- The lock and the link checks, exactly as 3_lock gives every other table.
ALTER TABLE "FieldItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Mandate" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "FieldDetail" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "FieldException" ENABLE ROW LEVEL SECURITY;
CREATE POLICY company ON "FieldItem" USING ("companyId" = app_company()) WITH CHECK ("companyId" = app_company());
CREATE POLICY company ON "Mandate" USING ("companyId" = app_company()) WITH CHECK ("companyId" = app_company());
CREATE POLICY company ON "FieldDetail" USING ("companyId" = app_company()) WITH CHECK ("companyId" = app_company());
CREATE POLICY company ON "FieldException" USING ("companyId" = app_company()) WITH CHECK ("companyId" = app_company());
GRANT SELECT, INSERT, UPDATE, DELETE ON "FieldItem", "Mandate", "FieldDetail", "FieldException" TO axiom_app;
CREATE TRIGGER "company_link_parentId" BEFORE INSERT OR UPDATE OF "parentId" ON "FieldItem" FOR EACH ROW EXECUTE FUNCTION app_check_link('parentId', 'FieldItem', 'id');
CREATE TRIGGER "company_link_openingId" BEFORE INSERT OR UPDATE OF "openingId" ON "Mandate" FOR EACH ROW EXECUTE FUNCTION app_check_link('openingId', 'Opening', 'id');
CREATE TRIGGER "company_link_cityId" BEFORE INSERT OR UPDATE OF "cityId" ON "Mandate" FOR EACH ROW EXECUTE FUNCTION app_check_link('cityId', 'FieldItem', 'id');
CREATE TRIGGER "company_link_lenderId" BEFORE INSERT OR UPDATE OF "lenderId" ON "Mandate" FOR EACH ROW EXECUTE FUNCTION app_check_link('lenderId', 'FieldItem', 'id');
CREATE TRIGGER "company_link_assigneeId" BEFORE INSERT OR UPDATE OF "assigneeId" ON "Mandate" FOR EACH ROW EXECUTE FUNCTION app_check_link('assigneeId', 'User', 'id');
CREATE TRIGGER "company_link_importId" BEFORE INSERT OR UPDATE OF "importId" ON "Mandate" FOR EACH ROW EXECUTE FUNCTION app_check_link('importId', 'ImportBatch', 'id');
CREATE TRIGGER "company_link_applicationId" BEFORE INSERT OR UPDATE OF "applicationId" ON "FieldDetail" FOR EACH ROW EXECUTE FUNCTION app_check_link('applicationId', 'Application', 'id');
CREATE TRIGGER "company_link_stateId" BEFORE INSERT OR UPDATE OF "stateId" ON "FieldDetail" FOR EACH ROW EXECUTE FUNCTION app_check_link('stateId', 'FieldItem', 'id');
CREATE TRIGGER "company_link_broughtById" BEFORE INSERT OR UPDATE OF "broughtById" ON "FieldDetail" FOR EACH ROW EXECUTE FUNCTION app_check_link('broughtById', 'User', 'id');
CREATE TRIGGER "company_link_agencyId" BEFORE INSERT OR UPDATE OF "agencyId" ON "FieldDetail" FOR EACH ROW EXECUTE FUNCTION app_check_link('agencyId', 'FieldItem', 'id');
CREATE TRIGGER "company_link_applicationId" BEFORE INSERT OR UPDATE OF "applicationId" ON "FieldException" FOR EACH ROW EXECUTE FUNCTION app_check_link('applicationId', 'Application', 'id');

-- Recorded in the same transaction as the change, so "unfinished" always means "nothing was applied" (scripts/migrate.mjs).
DO $$ BEGIN
  IF to_regclass('"_prisma_migrations"') IS NOT NULL THEN
    UPDATE "_prisma_migrations" SET "finished_at" = now(), "applied_steps_count" = 1
    WHERE "migration_name" = '9l_mandates' AND "finished_at" IS NULL AND "rolled_back_at" IS NULL;
  END IF;
END $$;
