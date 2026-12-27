-- Removes the offer tables (release 8). Redeploy release 7 first: release 8 cannot run without them.
-- Refused while they hold anything: then leave them, unused.
-- Run with: npx prisma db execute --file prisma/migrations/7_offers/undo.sql --schema prisma/schema.prisma
BEGIN;

SET LOCAL statement_timeout = '5s';
LOCK TABLE "User", "Drive", "OrgItem", "Employee", "Offer", "OfferVersion", "OfferFile", "LetterTemplate" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "Offer" UNION ALL SELECT 1 FROM "LetterTemplate") THEN
    RAISE EXCEPTION 'offers or letter templates exist; removing the tables would delete them';
  END IF;
END $$;

DROP TABLE "OfferVersion", "OfferFile", "Offer", "LetterTemplate";
DROP FUNCTION offer_keep_version();
DROP FUNCTION offer_keep_file();
DROP FUNCTION offer_keep_live();

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '7_offers';
COMMIT;
