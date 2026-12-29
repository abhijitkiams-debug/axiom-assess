-- Removes what release 18 added for the helpdesk. Redeploy release 17 first: release 18 cannot run without it. Release 17 also runs with it in place.
-- Refused once there is a question, since it would be lost: leave it, unused, and fix forward. Kinds of question go.
-- Run with: npx prisma db execute --file prisma/migrations/9h_helpdesk/undo.sql --schema prisma/schema.prisma
BEGIN;

SET LOCAL statement_timeout = '5s';
LOCK TABLE "Employee", "Desk", "HelpKind", "HelpQuestion", "HelpEntry", "HelpFile" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "HelpQuestion") THEN RAISE EXCEPTION 'questions for a desk exist; undoing would lose them'; END IF;
END $$;

DROP TABLE "HelpFile", "HelpEntry", "HelpQuestion", "HelpKind";
DROP FUNCTION help_keep_entry(), help_keep_file(), help_keep_open();

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '9h_helpdesk';
COMMIT;
