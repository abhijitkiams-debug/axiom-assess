-- Release 30: the agent that chases (specs/features/agent-chases, DESIGN section 6, ADR-015). Three new tables, locked like the rest (3_lock).
-- No row of today changes. They hold no text, and no number but the one a person gave for work messages. Runs after 9n_papers.
-- Way back: redeploy release 26, which runs with this in place. undo.sql takes it all away.

-- The new links briefly stop writes to this table. Waiting for that is limited to 5 seconds; after it nothing waits.
SET LOCAL statement_timeout = '5s';
LOCK TABLE "User" IN SHARE ROW EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

-- One open thing, for one person. What is open is asked of the dashboard's lines each time; this only keeps how often somebody was asked.
CREATE TABLE "AgentAsk" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL, -- Kind in src/lib/agent/words.ts
    "ref" TEXT NOT NULL, -- the line's own ID for it
    "userId" TEXT, -- who has to act; empty when they have no sign-in
    "times" INTEGER NOT NULL DEFAULT 0, -- messages that were sent
    "askedOn" DATE, -- the last of them
    "why" TEXT, -- it is the accountable person's, and why; empty: it is being asked
    "since" DATE NOT NULL,
    "endedOn" DATE,
    "end" TEXT, -- DONE | MOVED, to somebody else | OFF, the agent or the kind was switched off
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "AgentAsk_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AgentAsk_why_check" CHECK ("why" IN ('THREE', 'WRONG', 'OWN', 'NO_SIGNIN', 'NO_REMINDERS', 'NO_CONSENT', 'NO_PAGE', 'OVER')),
    CONSTRAINT "AgentAsk_userId_check" CHECK ("userId" IS NOT NULL OR "why" IS NOT NULL),
    CONSTRAINT "AgentAsk_end_check" CHECK (("endedOn" IS NULL) = ("end" IS NULL) AND "end" IN ('DONE', 'MOVED', 'OFF')),
    CONSTRAINT "AgentAsk_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AgentAsk_one_open" ON "AgentAsk"("kind", "ref", "userId") NULLS NOT DISTINCT WHERE "endedOn" IS NULL;
CREATE INDEX "AgentAsk_userId_idx" ON "AgentAsk"("userId");

-- A message to one person, for another to send. Together these are the log.
CREATE TABLE "AgentMessage" (
    "id" TEXT NOT NULL,
    "toId" TEXT NOT NULL,
    "senderId" TEXT NOT NULL, -- whose list it is on
    "firstSenderId" TEXT NOT NULL, -- differs once it went to the accountable person unsent
    "askIds" TEXT[] NOT NULL,
    "writtenOn" DATE NOT NULL,
    "since" DATE NOT NULL, -- on this sender's list
    "state" TEXT NOT NULL DEFAULT 'WAITING',
    "byId" TEXT, -- who said so; empty: the agent
    "at" TIMESTAMP(3),
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "AgentMessage_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AgentMessage_state_check" CHECK ("state" IN ('WAITING', 'SENT', 'TOLD', 'AWAY', 'WRONG', 'GONE', 'STOPPED')),
    CONSTRAINT "AgentMessage_toId_fkey" FOREIGN KEY ("toId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AgentMessage_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AgentMessage_one_open" ON "AgentMessage"("toId", "senderId", "firstSenderId") WHERE "state" = 'WAITING';
CREATE INDEX "AgentMessage_senderId_idx" ON "AgentMessage"("senderId");
CREATE INDEX "AgentMessage_writtenOn_idx" ON "AgentMessage"("writtenOn");

-- What a person said about reminders. No row: no number, and reminders as for everyone.
CREATE TABLE "WorkReminder" (
    "userId" TEXT NOT NULL,
    "off" BOOLEAN NOT NULL DEFAULT false,
    "number" TEXT, -- digits with the country code, as WhatsApp's link wants it
    "consentText" TEXT, -- the words they agreed to
    "consentAt" TIMESTAMP(3),
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "WorkReminder_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "WorkReminder_number_check" CHECK ("number" IS NULL OR ("number" ~ '^[1-9][0-9]{7,14}$' AND "consentText" IS NOT NULL AND "consentAt" IS NOT NULL)),
    CONSTRAINT "WorkReminder_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- The lock and the link checks, exactly as 3_lock gives every other table.
ALTER TABLE "AgentAsk" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AgentMessage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WorkReminder" ENABLE ROW LEVEL SECURITY;
CREATE POLICY company ON "AgentAsk" USING ("companyId" = app_company()) WITH CHECK ("companyId" = app_company());
CREATE POLICY company ON "AgentMessage" USING ("companyId" = app_company()) WITH CHECK ("companyId" = app_company());
CREATE POLICY company ON "WorkReminder" USING ("companyId" = app_company()) WITH CHECK ("companyId" = app_company());
GRANT SELECT, INSERT, UPDATE, DELETE ON "AgentAsk", "AgentMessage", "WorkReminder" TO axiom_app;
CREATE TRIGGER "company_link_userId" BEFORE INSERT OR UPDATE OF "userId" ON "AgentAsk" FOR EACH ROW EXECUTE FUNCTION app_check_link('userId', 'User', 'id');
CREATE TRIGGER "company_link_toId" BEFORE INSERT OR UPDATE OF "toId" ON "AgentMessage" FOR EACH ROW EXECUTE FUNCTION app_check_link('toId', 'User', 'id');
CREATE TRIGGER "company_link_senderId" BEFORE INSERT OR UPDATE OF "senderId" ON "AgentMessage" FOR EACH ROW EXECUTE FUNCTION app_check_link('senderId', 'User', 'id');
CREATE TRIGGER "company_link_userId" BEFORE INSERT OR UPDATE OF "userId" ON "WorkReminder" FOR EACH ROW EXECUTE FUNCTION app_check_link('userId', 'User', 'id');

-- Recorded in the same transaction as the change, so "unfinished" always means "nothing was applied" (scripts/migrate.mjs).
DO $$ BEGIN
  IF to_regclass('"_prisma_migrations"') IS NOT NULL THEN
    UPDATE "_prisma_migrations" SET "finished_at" = now(), "applied_steps_count" = 1
    WHERE "migration_name" = '9o_agent' AND "finished_at" IS NULL AND "rolled_back_at" IS NULL;
  END IF;
END $$;
