-- Removes what release 11 added for referrals. Redeploy release 10 first: release 11 cannot run without it.
-- Refused once anyone was referred, since who referred them would be lost: then leave it, unused, and fix forward. Links nobody used go.
-- Run with: npx prisma db execute --file prisma/migrations/9a_referrals/undo.sql --schema prisma/schema.prisma
BEGIN;

SET LOCAL statement_timeout = '5s';
LOCK TABLE "Employee", "Opening", "Application", "Referral" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "Application" WHERE "referredById" IS NOT NULL) THEN
    RAISE EXCEPTION 'people were referred; undoing would lose who referred them';
  END IF;
END $$;

DROP TRIGGER "company_link_referredById" ON "Application";
ALTER TABLE "Application" DROP COLUMN "referredById";
DROP TABLE "Referral";

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '9a_referrals';
COMMIT;
