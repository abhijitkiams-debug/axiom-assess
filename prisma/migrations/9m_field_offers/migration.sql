-- Release 25: the salary offered, off-role people, first visits and replacements (specs/features/field-hiring, DESIGN section 4). Three new tables, locked
-- like the rest (3_lock), and two empty columns: empty means "employed by us", as everyone is today. No row of today changes. Runs after 9l_mandates.
-- Way back: redeploy release 24, which runs with this in place. It takes off-role people for our own; off-role-people.sql lists them. undo.sql takes it all away.

-- The links briefly stop writes to these tables. Waiting for that is limited to 5 seconds; after it nothing waits.
SET LOCAL statement_timeout = '5s';
LOCK TABLE "Offer", "OfferVersion", "EmploymentPeriod", "Mandate", "FieldItem" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

-- The agency that employs them.
ALTER TABLE "OfferVersion" ADD COLUMN "employerId" TEXT,
  ADD CONSTRAINT "OfferVersion_employerId_fkey" FOREIGN KEY ("employerId") REFERENCES "FieldItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "EmploymentPeriod" ADD COLUMN "employerId" TEXT,
  ADD CONSTRAINT "EmploymentPeriod_employerId_fkey" FOREIGN KEY ("employerId") REFERENCES "FieldItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "OfferVersion_employerId_idx" ON "OfferVersion"("employerId");
CREATE INDEX "EmploymentPeriod_employerId_idx" ON "EmploymentPeriod"("employerId");

-- Two parts, so that whatever makes a letter can be given the first and has no way to the second (D7).
CREATE TABLE "OfferPay" (
    "versionId" TEXT NOT NULL,
    "terms" TEXT NOT NULL, -- base, variable, PF; sealed for "offer-terms:<versionId>" (ADR-008)
    "apart" TEXT NOT NULL, -- TDS and the agency's fee; sealed for "offer-apart:<versionId>"
    "savedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "OfferPay_pkey" PRIMARY KEY ("versionId"),
    CONSTRAINT "OfferPay_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "OfferVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- What fills a place (BR-1).
CREATE TABLE "FirstVisit" (
    "offerId" TEXT NOT NULL,
    "mandateId" TEXT NOT NULL,
    "on" DATE NOT NULL,
    "caseNumber" TEXT NOT NULL,
    "recordedById" TEXT NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "FirstVisit_pkey" PRIMARY KEY ("offerId"),
    CONSTRAINT "FirstVisit_caseNumber_check" CHECK (btrim("caseNumber") <> ''),
    CONSTRAINT "FirstVisit_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "Offer"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "FirstVisit_mandateId_fkey" FOREIGN KEY ("mandateId") REFERENCES "Mandate"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "FirstVisit_mandateId_idx" ON "FirstVisit"("mandateId");

-- The place of someone who backed out, opened again. It stays counted when their offer is cleared away a year later.
CREATE TABLE "Replacement" (
    "id" TEXT NOT NULL,
    "mandateId" TEXT NOT NULL,
    "offerId" TEXT,
    "byId" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "Replacement_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Replacement_mandateId_fkey" FOREIGN KEY ("mandateId") REFERENCES "Mandate"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Replacement_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "Offer"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "Replacement_offerId_key" ON "Replacement"("offerId");
CREATE INDEX "Replacement_mandateId_idx" ON "Replacement"("mandateId");

-- What somebody approved stays as it was: the employer beside the terms offer_keep_version (7_offers) already holds, and the pay once it was there to approve.
CREATE FUNCTION field_keep_offer() RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'an approved offer version cannot be changed' USING ERRCODE = 'check_violation';
END $$;
CREATE TRIGGER field_keep_employer BEFORE UPDATE OF "employerId" ON "OfferVersion" FOR EACH ROW
  WHEN (OLD."approvedAt" IS NOT NULL AND NEW."employerId" IS DISTINCT FROM OLD."employerId") EXECUTE FUNCTION field_keep_offer();
CREATE FUNCTION field_keep_pay() RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM "OfferVersion" v WHERE v."id" = OLD."versionId" AND v."approvedAt" >= OLD."savedAt") THEN
    RAISE EXCEPTION 'an approved offer version cannot be changed' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER field_keep_pay BEFORE UPDATE ON "OfferPay" FOR EACH ROW
  WHEN ((NEW."versionId", NEW."terms", NEW."apart", NEW."savedAt") IS DISTINCT FROM (OLD."versionId", OLD."terms", OLD."apart", OLD."savedAt")) EXECUTE FUNCTION field_keep_pay();

-- The lock and the link checks, exactly as 3_lock gives every other table.
ALTER TABLE "OfferPay" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "FirstVisit" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Replacement" ENABLE ROW LEVEL SECURITY;
CREATE POLICY company ON "OfferPay" USING ("companyId" = app_company()) WITH CHECK ("companyId" = app_company());
CREATE POLICY company ON "FirstVisit" USING ("companyId" = app_company()) WITH CHECK ("companyId" = app_company());
CREATE POLICY company ON "Replacement" USING ("companyId" = app_company()) WITH CHECK ("companyId" = app_company());
GRANT SELECT, INSERT, UPDATE, DELETE ON "OfferPay", "FirstVisit", "Replacement" TO axiom_app;
CREATE TRIGGER "company_link_employerId" BEFORE INSERT OR UPDATE OF "employerId" ON "OfferVersion" FOR EACH ROW EXECUTE FUNCTION app_check_link('employerId', 'FieldItem', 'id');
CREATE TRIGGER "company_link_employerId" BEFORE INSERT OR UPDATE OF "employerId" ON "EmploymentPeriod" FOR EACH ROW EXECUTE FUNCTION app_check_link('employerId', 'FieldItem', 'id');
CREATE TRIGGER "company_link_versionId" BEFORE INSERT OR UPDATE OF "versionId" ON "OfferPay" FOR EACH ROW EXECUTE FUNCTION app_check_link('versionId', 'OfferVersion', 'id');
CREATE TRIGGER "company_link_offerId" BEFORE INSERT OR UPDATE OF "offerId" ON "FirstVisit" FOR EACH ROW EXECUTE FUNCTION app_check_link('offerId', 'Offer', 'id');
CREATE TRIGGER "company_link_mandateId" BEFORE INSERT OR UPDATE OF "mandateId" ON "FirstVisit" FOR EACH ROW EXECUTE FUNCTION app_check_link('mandateId', 'Mandate', 'id');
CREATE TRIGGER "company_link_mandateId" BEFORE INSERT OR UPDATE OF "mandateId" ON "Replacement" FOR EACH ROW EXECUTE FUNCTION app_check_link('mandateId', 'Mandate', 'id');
CREATE TRIGGER "company_link_offerId" BEFORE INSERT OR UPDATE OF "offerId" ON "Replacement" FOR EACH ROW EXECUTE FUNCTION app_check_link('offerId', 'Offer', 'id');

-- Recorded in the same transaction as the change, so "unfinished" always means "nothing was applied" (scripts/migrate.mjs).
DO $$ BEGIN
  IF to_regclass('"_prisma_migrations"') IS NOT NULL THEN
    UPDATE "_prisma_migrations" SET "finished_at" = now(), "applied_steps_count" = 1
    WHERE "migration_name" = '9m_field_offers' AND "finished_at" IS NULL AND "rolled_back_at" IS NULL;
  END IF;
END $$;
