-- Release 10: openings (specs/features/openings, DESIGN section 2, Part A). Three new tables, locked like the rest (3_lock), and a company
-- may change its own name and address. No existing value changes, so release 9 keeps working on it. Way back: undo.sql.

-- The links briefly stop writes to these tables. Waiting for that is limited to 5 seconds; after it nothing waits.
SET LOCAL statement_timeout = '5s';
LOCK TABLE "Drive", "OrgItem", "User" IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE "Company", "Comment" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

-- The jobs page carries the company's name at an address of its own. Status and the rest stay the pilot's.
CREATE POLICY company_own ON "Company" FOR UPDATE USING ("id" = app_company()) WITH CHECK ("id" = app_company());
GRANT UPDATE ("name", "slug") ON "Company" TO axiom_app;

-- Title and role are the drive's (ADR-009).
CREATE TABLE "Opening" (
    "id" TEXT NOT NULL,
    "driveId" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "entityId" TEXT,
    "locationId" TEXT,
    "departmentId" TEXT,
    "employmentType" TEXT,
    "places" INTEGER NOT NULL DEFAULT 1,
    "lastDay" DATE,
    "state" TEXT NOT NULL DEFAULT 'DRAFT',
    "openedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "activeAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "Opening_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Opening_state_check" CHECK ("state" IN ('DRAFT', 'OPEN', 'PAUSED', 'CLOSED')),
    CONSTRAINT "Opening_places_check" CHECK ("places" BETWEEN 1 AND 1000),
    CONSTRAINT "Opening_type_check" CHECK ("employmentType" IN ('PERMANENT', 'FIXED_TERM', 'INTERN', 'CONTRACTOR')),
    CONSTRAINT "Opening_open_check" CHECK ("state" = 'DRAFT' OR ("description" <> '' AND "locationId" IS NOT NULL AND "openedAt" IS NOT NULL)),
    CONSTRAINT "Opening_closed_check" CHECK ("state" <> 'CLOSED' OR "closedAt" IS NOT NULL),
    CONSTRAINT "Opening_driveId_fkey" FOREIGN KEY ("driveId") REFERENCES "Drive"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Opening_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "OrgItem"("id") ON DELETE NO ACTION ON UPDATE CASCADE,
    CONSTRAINT "Opening_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "OrgItem"("id") ON DELETE NO ACTION ON UPDATE CASCADE,
    CONSTRAINT "Opening_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "OrgItem"("id") ON DELETE NO ACTION ON UPDATE CASCADE
);

CREATE TABLE "Application" (
    "id" TEXT NOT NULL,
    "openingId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "link" TEXT,
    "note" TEXT,
    "source" TEXT NOT NULL,
    "consentText" TEXT NOT NULL,
    "consentAt" TIMESTAMP(3) NOT NULL,
    "formKey" TEXT,
    "statusHash" TEXT,
    "addedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "movedAt" TIMESTAMP(3),
    "movedById" TEXT,
    "userId" TEXT,
    "accountMade" BOOLEAN NOT NULL DEFAULT false,
    "sameAsId" TEXT,
    "stoppedAt" TIMESTAMP(3),
    "stoppedById" TEXT,
    "reason" TEXT,
    "stopNote" TEXT,
    "decisionWas" JSONB,
    "withdrawnAt" TIMESTAMP(3),
    "deleteOn" DATE,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "Application_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Application_contact_check" CHECK ("email" IS NOT NULL OR "phone" IS NOT NULL),
    -- An account is on an application only once someone moved it in (BR-1).
    CONSTRAINT "Application_moved_check" CHECK (("movedAt" IS NULL) = ("movedById" IS NULL) AND ("movedAt" IS NOT NULL OR ("userId" IS NULL AND NOT "accountMade"))),
    CONSTRAINT "Application_stopped_check" CHECK (
      ("stoppedAt" IS NULL AND "stoppedById" IS NULL AND "reason" IS NULL AND "stopNote" IS NULL AND "decisionWas" IS NULL)
      OR ("stoppedAt" IS NOT NULL AND "stoppedById" IS NOT NULL AND "reason" IS NOT NULL
        AND "reason" IN ('SKILLS', 'EXPERIENCE', 'LOCATION', 'NOTICE', 'FILLED', 'NO_REPLY', 'OTHER'))),
    CONSTRAINT "Application_same_check" CHECK ("sameAsId" IS NULL OR ("sameAsId" <> "id" AND "movedAt" IS NULL)),
    CONSTRAINT "Application_openingId_fkey" FOREIGN KEY ("openingId") REFERENCES "Opening"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Application_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Application_sameAsId_fkey" FOREIGN KEY ("sameAsId") REFERENCES "Application"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- Apart from the application, so that lists never load it. Sealed, bound to its own row (ADR-008).
CREATE TABLE "ApplicationFile" (
    "applicationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "ApplicationFile_pkey" PRIMARY KEY ("applicationId"),
    CONSTRAINT "ApplicationFile_type_check" CHECK ("type" IN ('pdf', 'docx')),
    CONSTRAINT "ApplicationFile_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
-- Encrypted bytes do not get smaller, so Postgres need not try.
ALTER TABLE "ApplicationFile" ALTER COLUMN "data" SET STORAGE EXTERNAL;

-- Staff comment on an applicant before there is an account (FR-A11). A comment is about one or the other; moving in hands it over.
ALTER TABLE "Comment" ALTER COLUMN "candidateId" DROP NOT NULL,
  ADD COLUMN "applicationId" TEXT,
  ADD CONSTRAINT "Comment_about_check" CHECK (("candidateId" IS NULL) <> ("applicationId" IS NULL)),
  ADD CONSTRAINT "Comment_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "Comment_applicationId_idx" ON "Comment"("applicationId");

CREATE UNIQUE INDEX "Opening_driveId_key" ON "Opening"("driveId");
CREATE INDEX "Opening_entityId_idx" ON "Opening"("entityId");
CREATE INDEX "Opening_locationId_idx" ON "Opening"("locationId");
CREATE INDEX "Opening_departmentId_idx" ON "Opening"("departmentId");
-- Pressing Apply twice is one application, and a person is in an opening once (BR-4).
CREATE UNIQUE INDEX "Application_openingId_formKey_key" ON "Application"("openingId", "formKey");
CREATE UNIQUE INDEX "Application_openingId_userId_key" ON "Application"("openingId", "userId");
CREATE UNIQUE INDEX "Application_statusHash_key" ON "Application"("statusHash");
CREATE INDEX "Application_openingId_createdAt_idx" ON "Application"("openingId", "createdAt");
CREATE INDEX "Application_userId_idx" ON "Application"("userId");
CREATE INDEX "Application_sameAsId_idx" ON "Application"("sameAsId");
CREATE INDEX "Application_deleteOn_idx" ON "Application"("deleteOn");

-- The lock and the link checks, exactly as 3_lock gives every other table.
DO $$
DECLARE
  r RECORD;
  added TEXT[] := ARRAY['Opening', 'Application', 'ApplicationFile'];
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
    WHERE c.contype = 'f' AND c.connamespace = current_schema()::regnamespace AND (ch.relname = ANY (added) OR c.conname = 'Comment_applicationId_fkey')
  LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE OF %I ON %I FOR EACH ROW EXECUTE FUNCTION app_check_link(%L, %L, %L)',
      'company_link_' || r.col, r.col, r.child, r.col, r.parent, r.key);
  END LOOP;
END $$;

-- Recorded in the same transaction as the change, so "unfinished" always means "nothing was applied" (scripts/migrate.mjs).
DO $$ BEGIN
  IF to_regclass('"_prisma_migrations"') IS NOT NULL THEN
    UPDATE "_prisma_migrations" SET "finished_at" = now(), "applied_steps_count" = 1
    WHERE "migration_name" = '9_openings' AND "finished_at" IS NULL AND "rolled_back_at" IS NULL;
  END IF;
END $$;
