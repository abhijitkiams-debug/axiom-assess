-- Removes what release 9 added for joining. Redeploy release 8 first: release 9 cannot run without it.
-- Refused once anything of a joiner would be lost, or someone has joined: then leave it, unused, and fix forward.
-- Run with: npx prisma db execute --file prisma/migrations/8_joining/undo.sql --schema prisma/schema.prisma
BEGIN;

SET LOCAL statement_timeout = '5s';
LOCK TABLE "Employee", "Offer", "OfferFile", "Joining", "JoiningTask" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM "Offer" WHERE "state" = 'JOINED'
    UNION ALL SELECT 1 FROM "OfferFile" WHERE "kind" NOT IN ('LETTER', 'SIGNED')
    UNION ALL SELECT 1 FROM "JoiningTask"
    UNION ALL SELECT 1 FROM "Joining" WHERE "check" <> 'NOT_NEEDED'
      OR num_nonnulls("moveReason", "personalEmail", "phone", "birthDate", "address", "emergencyName", "emergencyPhone", "checkNote", "hold", "letterId", "signedId") > 0
  ) THEN
    RAISE EXCEPTION 'joining details, documents or tasks exist; undoing would delete them';
  END IF;
END $$;

DROP TABLE "JoiningTask", "Joining";
DROP FUNCTION joining_keep_signed();
ALTER TABLE "Offer" DROP CONSTRAINT "Offer_joined_check";

-- As 7_offers made it.
CREATE OR REPLACE FUNCTION offer_keep_file() RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF (NEW."id", NEW."offerId", NEW."kind", NEW."name", NEW."type", NEW."size", NEW."sha256", NEW."createdById", NEW."createdAt")
     IS DISTINCT FROM (OLD."id", OLD."offerId", OLD."kind", OLD."name", OLD."type", OLD."size", OLD."sha256", OLD."createdById", OLD."createdAt")
     OR (NEW."data" IS NOT NULL AND NEW."data" IS DISTINCT FROM OLD."data") THEN
    RAISE EXCEPTION 'a stored offer file cannot be changed' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
ALTER TABLE "OfferFile"
    DROP CONSTRAINT "OfferFile_document_check",
    DROP CONSTRAINT "OfferFile_kind_check",
    ADD CONSTRAINT "OfferFile_kind_check" CHECK ("kind" IN ('LETTER', 'SIGNED')),
    DROP COLUMN "documentId", DROP COLUMN "review", DROP COLUMN "reviewReason";

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '8_joining';
COMMIT;
