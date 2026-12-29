-- Release 18: the helpdesk (specs/features/run-the-day, DESIGN sections 2 and 6). Four new tables, locked like the rest (3_lock). Runs after 9g_assets.
-- Way back: redeploy release 17, which never reads them; what is stored waits. undo.sql takes them away.

-- The links briefly stop writes to these tables. Waiting for that is limited to 5 seconds; after it nothing waits.
SET LOCAL statement_timeout = '5s';
LOCK TABLE "Employee", "Desk" IN SHARE ROW EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

-- What a desk answers. "days": working days to answer. "firstId": who gets it first. "offered": can be asked; one with questions is taken off, not deleted.
CREATE TABLE "HelpKind" (
    "id" TEXT NOT NULL,
    "deskId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "days" INTEGER NOT NULL,
    "firstId" TEXT,
    "private" BOOLEAN NOT NULL DEFAULT false,
    "offered" BOOLEAN NOT NULL DEFAULT true,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "HelpKind_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "HelpKind_days_check" CHECK ("days" BETWEEN 1 AND 30),
    CONSTRAINT "HelpKind_deskId_fkey" FOREIGN KEY ("deskId") REFERENCES "Desk"("id") ON DELETE NO ACTION ON UPDATE CASCADE,
    CONSTRAINT "HelpKind_firstId_fkey" FOREIGN KEY ("firstId") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- Its desk is its kind's. "answererId" is empty when the desk has nobody. "askedOn" and "days": the clock it was promised, begun again when it is opened
-- again. "seen": the last entry the person has read. "took": working days used, without those spent waiting for the person.
CREATE TABLE "HelpQuestion" (
    "id" TEXT NOT NULL,
    "askerId" TEXT NOT NULL,
    "kindId" TEXT NOT NULL,
    "answererId" TEXT,
    "private" BOOLEAN NOT NULL DEFAULT false,
    "state" TEXT NOT NULL DEFAULT 'OPEN',
    "subject" BYTEA NOT NULL,
    "askedOn" DATE NOT NULL,
    "days" INTEGER NOT NULL,
    "seen" INTEGER NOT NULL DEFAULT 1,
    "closedOn" DATE,
    "took" INTEGER,
    "late" BOOLEAN,
    "formKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "HelpQuestion_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "HelpQuestion_state_check" CHECK ("state" IN ('OPEN', 'WAITING', 'CLOSED')),
    CONSTRAINT "HelpQuestion_closed_check" CHECK (("state" = 'CLOSED') = ("closedOn" IS NOT NULL) AND ("closedOn" IS NULL) = ("took" IS NULL) AND ("closedOn" IS NULL) = ("late" IS NULL)),
    CONSTRAINT "HelpQuestion_askerId_fkey" FOREIGN KEY ("askerId") REFERENCES "Employee"("id") ON DELETE NO ACTION ON UPDATE CASCADE,
    CONSTRAINT "HelpQuestion_kindId_fkey" FOREIGN KEY ("kindId") REFERENCES "HelpKind"("id") ON DELETE NO ACTION ON UPDATE CASCADE,
    CONSTRAINT "HelpQuestion_answererId_fkey" FOREIGN KEY ("answererId") REFERENCES "Employee"("id") ON DELETE NO ACTION ON UPDATE CASCADE
);

-- What was said and what happened. The person: ASKED, SAID, CLOSED, REOPENED. The desk: REPLY, WAIT (a reply that waits for them), ANSWER (closes it),
-- NOTE (only for the desk that wrote it, "deskId"), HANDED (to "deskId", and "toId" there).
CREATE TABLE "HelpEntry" (
    "id" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "step" TEXT NOT NULL,
    "text" BYTEA,
    "deskId" TEXT,
    "toId" TEXT,
    "on" DATE NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "HelpEntry_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "HelpEntry_step_check" CHECK ("step" IN ('ASKED', 'SAID', 'CLOSED', 'REOPENED', 'REPLY', 'WAIT', 'ANSWER', 'NOTE', 'HANDED')),
    CONSTRAINT "HelpEntry_text_check" CHECK ("text" IS NOT NULL OR "step" IN ('CLOSED', 'HANDED')),
    CONSTRAINT "HelpEntry_deskId_check" CHECK (("step" IN ('NOTE', 'HANDED')) = ("deskId" IS NOT NULL) AND ("toId" IS NULL OR "step" = 'HANDED')),
    CONSTRAINT "HelpEntry_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "HelpQuestion"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "HelpEntry_deskId_fkey" FOREIGN KEY ("deskId") REFERENCES "Desk"("id") ON DELETE NO ACTION ON UPDATE CASCADE,
    CONSTRAINT "HelpEntry_toId_fkey" FOREIGN KEY ("toId") REFERENCES "Employee"("id") ON DELETE NO ACTION ON UPDATE CASCADE
);

-- Sealed, its name too: "complaint about my manager.pdf" says enough.
CREATE TABLE "HelpFile" (
    "id" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "n" INTEGER NOT NULL,
    "name" BYTEA NOT NULL,
    "type" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "HelpFile_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "HelpFile_type_check" CHECK ("type" IN ('pdf', 'jpg', 'png')),
    CONSTRAINT "HelpFile_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "HelpEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "HelpKind_name_key" ON "HelpKind"("deskId", lower("name"));
CREATE INDEX "HelpKind_firstId_idx" ON "HelpKind"("firstId");
CREATE UNIQUE INDEX "HelpQuestion_askerId_formKey_key" ON "HelpQuestion"("askerId", "formKey");
CREATE INDEX "HelpQuestion_kindId_state_idx" ON "HelpQuestion"("kindId", "state");
CREATE INDEX "HelpQuestion_answererId_idx" ON "HelpQuestion"("answererId");
CREATE INDEX "HelpQuestion_state_closedOn_idx" ON "HelpQuestion"("state", "closedOn");
CREATE UNIQUE INDEX "HelpEntry_questionId_seq_key" ON "HelpEntry"("questionId", "seq");
CREATE INDEX "HelpEntry_deskId_idx" ON "HelpEntry"("deskId");
CREATE INDEX "HelpEntry_toId_idx" ON "HelpEntry"("toId");
CREATE UNIQUE INDEX "HelpFile_entryId_n_key" ON "HelpFile"("entryId", "n");

-- The lock and the link checks, exactly as 3_lock gives every other table.
DO $$
DECLARE
  r RECORD;
  added TEXT[] := ARRAY['HelpKind', 'HelpQuestion', 'HelpEntry', 'HelpFile'];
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

-- What was said is never edited. An entry is the next in its question and goes only with it.
CREATE FUNCTION help_keep_entry() RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'UPDATE' OR (TG_OP = 'DELETE' AND EXISTS (SELECT 1 FROM "HelpQuestion" WHERE "id" = OLD."questionId")) THEN
    RAISE EXCEPTION 'what was said cannot be changed' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  IF NEW."seq" < 1 OR NEW."seq" > COALESCE((SELECT max("seq") FROM "HelpEntry" WHERE "questionId" = NEW."questionId"), 0) + 1 THEN
    RAISE EXCEPTION 'this is not the next in its question' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER help_keep_entry BEFORE INSERT OR UPDATE OR DELETE ON "HelpEntry" FOR EACH ROW EXECUTE FUNCTION help_keep_entry();

CREATE FUNCTION help_keep_file() RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'UPDATE' OR EXISTS (SELECT 1 FROM "HelpEntry" WHERE "id" = OLD."entryId") THEN
    RAISE EXCEPTION 'what was said cannot be changed' USING ERRCODE = 'check_violation';
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER help_keep_file BEFORE UPDATE OR DELETE ON "HelpFile" FOR EACH ROW EXECUTE FUNCTION help_keep_file();

CREATE FUNCTION help_keep_open() RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF OLD."state" <> 'CLOSED' THEN RAISE EXCEPTION 'this question is still open' USING ERRCODE = 'check_violation'; END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER help_keep_open BEFORE DELETE ON "HelpQuestion" FOR EACH ROW EXECUTE FUNCTION help_keep_open();

-- Recorded in the same transaction as the change, so "unfinished" always means "nothing was applied" (scripts/migrate.mjs).
DO $$ BEGIN
  IF to_regclass('"_prisma_migrations"') IS NOT NULL THEN
    UPDATE "_prisma_migrations" SET "finished_at" = now(), "applied_steps_count" = 1
    WHERE "migration_name" = '9h_helpdesk' AND "finished_at" IS NULL AND "rolled_back_at" IS NULL;
  END IF;
END $$;
