-- Removes what release 25 added for field offers. Redeploy release 24 first: release 25 cannot run without it. Release 24 also runs with it in place.
-- Refused once there is something to lose: leave it, unused, and fix forward.
-- Run with: npx prisma db execute --file prisma/migrations/9m_field_offers/undo.sql --schema prisma/schema.prisma
BEGIN;

SET LOCAL statement_timeout = '5s';
LOCK TABLE "Offer", "OfferVersion", "EmploymentPeriod", "Mandate", "FieldItem", "OfferPay", "FirstVisit", "Replacement" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "OfferPay") OR EXISTS (SELECT 1 FROM "FirstVisit") OR EXISTS (SELECT 1 FROM "Replacement")
    OR EXISTS (SELECT 1 FROM "OfferVersion" WHERE "employerId" IS NOT NULL) OR EXISTS (SELECT 1 FROM "EmploymentPeriod" WHERE "employerId" IS NOT NULL) THEN
    RAISE EXCEPTION 'salaries offered, off-role people, first visits or replacements exist; undoing would lose them';
  END IF;
END $$;

DROP TABLE "OfferPay", "FirstVisit", "Replacement";
DROP TRIGGER field_keep_employer ON "OfferVersion";
DROP TRIGGER "company_link_employerId" ON "OfferVersion";
DROP TRIGGER "company_link_employerId" ON "EmploymentPeriod";
ALTER TABLE "OfferVersion" DROP COLUMN "employerId";
ALTER TABLE "EmploymentPeriod" DROP COLUMN "employerId";
DROP FUNCTION field_keep_offer();
DROP FUNCTION field_keep_pay();

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '9m_field_offers';
COMMIT;
