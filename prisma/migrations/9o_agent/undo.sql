-- Removes what release 30 added for the agent. Redeploy release 26 first: release 30 cannot run without it. Release 26 also runs with it in place.
-- Refused once there is something to lose: leave it, unused, and fix forward.
-- Run with: npx prisma db execute --file prisma/migrations/9o_agent/undo.sql --schema prisma/schema.prisma
BEGIN;

SET LOCAL statement_timeout = '5s';
LOCK TABLE "User", "AgentAsk", "AgentMessage", "WorkReminder" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "AgentAsk") OR EXISTS (SELECT 1 FROM "AgentMessage") OR EXISTS (SELECT 1 FROM "WorkReminder") THEN
    RAISE EXCEPTION 'the agent''s records or work numbers exist; undoing would lose them';
  END IF;
END $$;

DROP TABLE "AgentAsk", "AgentMessage", "WorkReminder";

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '9o_agent';
COMMIT;
