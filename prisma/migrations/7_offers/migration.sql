-- Release 8: offers (specs/features/offer-and-join, DESIGN section 2). Four new empty tables, locked like the rest (3_lock).
-- No existing row or column changes, so release 7 keeps working on it. Way back: undo.sql, only while the tables are empty.

-- The links briefly stop writes to these tables. Waiting for that is limited to 5 seconds; after it nothing waits.
SET LOCAL statement_timeout = '5s';
LOCK TABLE "User", "Drive", "OrgItem", "Employee" IN SHARE ROW EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

CREATE TABLE "LetterTemplate" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "retired" BOOLEAN NOT NULL DEFAULT false,
    "updatedById" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "LetterTemplate_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Offer" (
    "id" TEXT NOT NULL,
    "candidateId" TEXT NOT NULL,
    "driveId" TEXT,
    "state" TEXT NOT NULL DEFAULT 'DRAFT',
    "live" INTEGER NOT NULL DEFAULT 1,
    "answerBy" DATE,
    "endedAt" TIMESTAMP(3),
    "endReason" TEXT,
    "employeeId" TEXT,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "Offer_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Offer_state_check" CHECK ("state" IN ('DRAFT', 'WAITING', 'SENT', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'WITHDRAWN', 'JOINED', 'NO_SHOW')),
    CONSTRAINT "Offer_ended_check" CHECK (("endedAt" IS NOT NULL) = ("state" IN ('DECLINED', 'EXPIRED', 'WITHDRAWN', 'JOINED', 'NO_SHOW'))),
    CONSTRAINT "Offer_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Offer_driveId_fkey" FOREIGN KEY ("driveId") REFERENCES "Drive"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Offer_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE NO ACTION ON UPDATE CASCADE
);

CREATE TABLE "OfferFile" (
    "id" TEXT NOT NULL,
    "offerId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "data" BYTEA,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "OfferFile_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "OfferFile_kind_check" CHECK ("kind" IN ('LETTER', 'SIGNED')),
    CONSTRAINT "OfferFile_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "Offer"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
-- Encrypted bytes do not get smaller, so Postgres need not try.
ALTER TABLE "OfferFile" ALTER COLUMN "data" SET STORAGE EXTERNAL;

CREATE TABLE "OfferVersion" (
    "id" TEXT NOT NULL,
    "offerId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "departmentId" TEXT,
    "gradeId" TEXT,
    "designationId" TEXT,
    "costCentreId" TEXT,
    "managerId" TEXT,
    "employmentType" "EmploymentType",
    "joinOn" DATE,
    "letterId" TEXT,
    "letterInput" TEXT,
    "editorIds" TEXT[] NOT NULL,
    "submittedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "returnReason" TEXT,
    "answer" TEXT,
    "answeredAt" TIMESTAMP(3),
    "typedName" TEXT,
    "letterSha" TEXT,
    "passwordSetAt" TIMESTAMP(3),
    "signedId" TEXT,
    "declineReason" TEXT,
    "answerNote" TEXT,
    "recordedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "OfferVersion_pkey" PRIMARY KEY ("id"),
    -- Nobody approves what they prepared or changed (BR-1), and nothing incomplete is approved.
    CONSTRAINT "OfferVersion_approved_check" CHECK (
      ("approvedAt" IS NULL) = ("approvedById" IS NULL)
      AND ("approvedAt" IS NULL OR ("letterId" IS NOT NULL AND "joinOn" IS NOT NULL AND "employmentType" IS NOT NULL AND "title" <> '' AND NOT ("approvedById" = ANY ("editorIds"))))),
    -- Nothing is answered before it is approved, and an acceptance always says how it was given.
    CONSTRAINT "OfferVersion_answer_check" CHECK (
      ("answer" IS NULL AND "answeredAt" IS NULL)
      OR ("approvedAt" IS NOT NULL AND "answeredAt" IS NOT NULL AND CASE "answer"
        WHEN 'ACCEPTED' THEN "typedName" IS NOT NULL AND "letterSha" IS NOT NULL AND "signedId" IS NOT NULL AND "recordedById" IS NULL
        WHEN 'PAPER' THEN "letterSha" IS NOT NULL AND "signedId" IS NOT NULL AND "recordedById" IS NOT NULL AND "answerNote" IS NOT NULL
        WHEN 'DECLINED' THEN "declineReason" IS NOT NULL
        ELSE false END)),
    CONSTRAINT "OfferVersion_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "Offer"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "OfferVersion_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "OrgItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "OfferVersion_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "OrgItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "OfferVersion_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "OrgItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "OfferVersion_gradeId_fkey" FOREIGN KEY ("gradeId") REFERENCES "OrgItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "OfferVersion_designationId_fkey" FOREIGN KEY ("designationId") REFERENCES "OrgItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "OfferVersion_costCentreId_fkey" FOREIGN KEY ("costCentreId") REFERENCES "OrgItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "OfferVersion_managerId_fkey" FOREIGN KEY ("managerId") REFERENCES "Employee"("id") ON DELETE NO ACTION ON UPDATE CASCADE,
    CONSTRAINT "OfferVersion_letterId_fkey" FOREIGN KEY ("letterId") REFERENCES "OfferFile"("id") ON DELETE NO ACTION ON UPDATE CASCADE,
    CONSTRAINT "OfferVersion_signedId_fkey" FOREIGN KEY ("signedId") REFERENCES "OfferFile"("id") ON DELETE NO ACTION ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "LetterTemplate_companyId_name_key" ON "LetterTemplate"("companyId", "name");
-- One live offer per person (BR-2).
CREATE UNIQUE INDEX "Offer_one_live" ON "Offer"("candidateId") WHERE "state" IN ('DRAFT', 'WAITING', 'SENT', 'ACCEPTED');
CREATE INDEX "Offer_candidateId_idx" ON "Offer"("candidateId");
CREATE INDEX "Offer_driveId_idx" ON "Offer"("driveId");
CREATE INDEX "Offer_employeeId_idx" ON "Offer"("employeeId");
CREATE UNIQUE INDEX "OfferVersion_offerId_number_key" ON "OfferVersion"("offerId", "number");
CREATE INDEX "OfferFile_offerId_idx" ON "OfferFile"("offerId");

-- The lock and the link checks, exactly as 3_lock gives every other table.
DO $$
DECLARE
  r RECORD;
  added TEXT[] := ARRAY['LetterTemplate', 'Offer', 'OfferFile', 'OfferVersion'];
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

-- The triggers below run after the company_link_ ones (they fire by name).

-- An approved version keeps its terms and letter, and an answer stays as it was given (BR-4), whatever the code does.
-- What was typed for the letter may still be cleared away.
CREATE FUNCTION offer_keep_version() RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."approvedAt" IS NOT NULL AND EXISTS (SELECT 1 FROM "Offer" WHERE "id" = OLD."offerId") THEN
      RAISE EXCEPTION 'an approved offer version cannot be deleted' USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD."approvedAt" IS NOT NULL AND (
    (NEW."offerId", NEW."number", NEW."name", NEW."title", NEW."entityId", NEW."locationId", NEW."departmentId", NEW."gradeId", NEW."designationId", NEW."costCentreId", NEW."managerId", NEW."employmentType", NEW."joinOn", NEW."letterId", NEW."editorIds", NEW."submittedAt", NEW."approvedById", NEW."approvedAt")
    IS DISTINCT FROM
    (OLD."offerId", OLD."number", OLD."name", OLD."title", OLD."entityId", OLD."locationId", OLD."departmentId", OLD."gradeId", OLD."designationId", OLD."costCentreId", OLD."managerId", OLD."employmentType", OLD."joinOn", OLD."letterId", OLD."editorIds", OLD."submittedAt", OLD."approvedById", OLD."approvedAt")
    OR (NEW."letterInput" IS NOT NULL AND NEW."letterInput" IS DISTINCT FROM OLD."letterInput")) THEN
    RAISE EXCEPTION 'an approved offer version cannot be changed' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD."answeredAt" IS NOT NULL AND
    (NEW."answer", NEW."answeredAt", NEW."typedName", NEW."letterSha", NEW."passwordSetAt", NEW."signedId", NEW."declineReason", NEW."answerNote", NEW."recordedById")
    IS DISTINCT FROM
    (OLD."answer", OLD."answeredAt", OLD."typedName", OLD."letterSha", OLD."passwordSetAt", OLD."signedId", OLD."declineReason", OLD."answerNote", OLD."recordedById") THEN
    RAISE EXCEPTION 'an answer to an offer cannot be changed' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER offer_keep_version BEFORE UPDATE OR DELETE ON "OfferVersion" FOR EACH ROW EXECUTE FUNCTION offer_keep_version();

-- A stored file is never swapped for another. Its bytes can only be cleared away.
CREATE FUNCTION offer_keep_file() RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF (NEW."id", NEW."offerId", NEW."kind", NEW."name", NEW."type", NEW."size", NEW."sha256", NEW."createdById", NEW."createdAt")
     IS DISTINCT FROM (OLD."id", OLD."offerId", OLD."kind", OLD."name", OLD."type", OLD."size", OLD."sha256", OLD."createdById", OLD."createdAt")
     OR (NEW."data" IS NOT NULL AND NEW."data" IS DISTINCT FROM OLD."data") THEN
    RAISE EXCEPTION 'a stored offer file cannot be changed' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER offer_keep_file BEFORE UPDATE ON "OfferFile" FOR EACH ROW EXECUTE FUNCTION offer_keep_file();

-- A live offer, and one that led to a job, cannot be deleted, so neither can the candidate it belongs to (BR-5), by any path.
CREATE FUNCTION offer_keep_live() RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF OLD."state" IN ('DRAFT', 'WAITING', 'SENT', 'ACCEPTED', 'JOINED') THEN
    RAISE EXCEPTION 'this person has an offer in progress' USING ERRCODE = 'check_violation';
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER offer_keep_live BEFORE DELETE ON "Offer" FOR EACH ROW EXECUTE FUNCTION offer_keep_live();

-- Recorded in the same transaction as the change, so "unfinished" always means "nothing was applied" (scripts/migrate.mjs).
DO $$ BEGIN
  IF to_regclass('"_prisma_migrations"') IS NOT NULL THEN
    UPDATE "_prisma_migrations" SET "finished_at" = now(), "applied_steps_count" = 1
    WHERE "migration_name" = '7_offers' AND "finished_at" IS NULL AND "rolled_back_at" IS NULL;
  END IF;
END $$;
