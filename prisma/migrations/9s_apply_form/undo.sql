-- Removes what release 35 added for the longer application form. Redeploy the release before first: release 35 cannot run without it. The release before also runs
-- with it in place. Refused while anybody answered the form, or HR set it or a job's facts, since that would be lost: leave it, unused, and fix forward.
-- Run with: npx prisma db execute --file prisma/migrations/9s_apply_form/undo.sql --schema prisma/schema.prisma
BEGIN;

SET LOCAL statement_timeout = '5s';
LOCK TABLE "Opening", "Application", "Prospect", "FormField" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "FormField")
    OR EXISTS (SELECT 1 FROM "Application" WHERE num_nonnulls("kind", "profile", "answers", "expectedPay") > 0)
    OR EXISTS (SELECT 1 FROM "Prospect" WHERE num_nonnulls("kind", "profile", "answers", "expectedPay", "statusHash") > 0)
    OR EXISTS (SELECT 1 FROM "Opening" WHERE num_nonnulls("takes", "yearsFrom", "yearsTo", "workMode", "education", "payShown") > 0 OR cardinality("skills") > 0) THEN
    RAISE EXCEPTION 'answers to the form, its settings or facts about a job exist; undoing would lose them';
  END IF;
END $$;

DROP TABLE "FormField";
ALTER TABLE "Prospect" DROP COLUMN "kind", DROP COLUMN "profile", DROP COLUMN "answers", DROP COLUMN "expectedPay", DROP COLUMN "statusHash";
ALTER TABLE "Application" DROP COLUMN "kind", DROP COLUMN "profile", DROP COLUMN "answers", DROP COLUMN "expectedPay";
ALTER TABLE "Opening" DROP COLUMN "takes", DROP COLUMN "yearsFrom", DROP COLUMN "yearsTo", DROP COLUMN "workMode", DROP COLUMN "skills", DROP COLUMN "education", DROP COLUMN "payShown";

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '9s_apply_form';
COMMIT;
